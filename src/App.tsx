/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI } from "@google/genai";
import { motion, AnimatePresence } from 'motion/react';
import { Mic, MicOff, Volume2, VolumeX, Terminal, Search, Globe, Clock, Calendar, Music, Command, Info } from 'lucide-react';

// --- Types ---
interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: Date;
}

interface CommandResult {
  text: string;
  action?: {
    type: 'open' | 'search' | 'time' | 'date' | 'music' | 'none';
    payload?: string;
  };
}

// --- Constants ---
const GEMINI_MODEL = "gemini-3-flash-preview";
const SYSTEM_INSTRUCTION = `You are JARVIS, a highly sophisticated AI assistant. 
Your responses should be professional, concise, and helpful.
ALWAYS address the user as 'Rahul'. NEVER use 'Sir' or 'Boss'.

GUIDELINES:
1. If Rahul asks for information about a topic (e.g., "Who is Einstein?", "Tell me about Mars"), provide a detailed and helpful answer directly in the "text" field. Set action type to "none". DO NOT use the SEARCH action for general knowledge queries unless explicitly asked to "search on Google".
2. If the user's command is unclear, garbled, or you are unsure of the intent, politely ask Rahul to repeat or clarify in the "text" field. Set action type to "none".
3. Use the following actions ONLY when appropriate:
   - OPEN: Open a specific website. Payload must be a full URL.
   - SEARCH: ONLY if explicitly asked to "search for" or "look up on Google". Payload is the query.
   - TIME: Current time.
   - DATE: Today's date.
   - MUSIC: Play music (simulated).
   - WHATSAPP: Send a message. Payload is the text.
   - NONE: General conversation or providing information directly.

Format your response as a JSON object:
{
  "text": "Your spoken response here",
  "action": {
    "type": "open" | "search" | "time" | "date" | "music" | "whatsapp" | "none",
    "payload": "URL or search query or message text or null"
  }
}`;

// --- Components ---

const Visualizer = ({ active }: { active: boolean }) => {
  return (
    <div className="flex items-center gap-1 h-6">
      {[...Array(8)].map((_, i) => (
        <motion.div
          key={i}
          animate={{
            height: active ? [4, 16, 6, 20, 4] : 4,
            opacity: active ? [0.6, 1, 0.6] : 0.3,
          }}
          transition={{
            duration: 0.6,
            repeat: Infinity,
            delay: i * 0.08,
            ease: "easeInOut",
          }}
          className="w-0.5 bg-[#00ADB5] rounded-full shadow-[0_0_8px_rgba(0,173,181,0.4)]"
        />
      ))}
    </div>
  );
};

const JarvisOrb = ({ isListening, isSpeaking, toggleListening }: { isListening: boolean; isSpeaking: boolean; toggleListening: () => void }) => {
  return (
    <div className="relative flex flex-col items-center justify-center gap-6">
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={toggleListening}
        className={`relative w-32 h-32 rounded-full flex items-center justify-center transition-all duration-500 border-2 ${
          isListening 
            ? 'bg-[#00ADB5]/20 border-[#00ADB5] shadow-[0_0_30px_rgba(0,173,181,0.4)]' 
            : 'bg-[#161B22] border-[#00ADB5]/30 hover:border-[#00ADB5]/60'
        }`}
      >
        <AnimatePresence mode="wait">
          {isListening ? (
            <motion.div
              key="mic-off"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
            >
              <MicOff className="w-10 h-10 text-[#00ADB5]" />
            </motion.div>
          ) : (
            <motion.div
              key="mic-on"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
            >
              <Mic className="w-10 h-10 text-[#00ADB5]" />
            </motion.div>
          )}
        </AnimatePresence>
        
        {/* Pulse effect when listening */}
        {isListening && (
          <motion.div
            animate={{ scale: [1, 1.4], opacity: [0.5, 0] }}
            transition={{ repeat: Infinity, duration: 1.5 }}
            className="absolute inset-0 rounded-full border-2 border-[#00ADB5]"
          />
        )}
      </motion.button>
      
      <Visualizer active={isSpeaking} />
    </div>
  );
};

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [status, setStatus] = useState("System Ready");
  const [hasGreeted, setHasGreeted] = useState(false);
  
  const recognitionRef = useRef<any>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const aiRef = useRef<any>(null);

  // Initialize AI and Speech
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsSupported(false);
      setStatus("Incompatible System");
      return;
    }

    recognitionRef.current = new SpeechRecognition();
    recognitionRef.current.continuous = false;
    recognitionRef.current.interimResults = false;
    recognitionRef.current.lang = 'en-US';

    synthRef.current = window.speechSynthesis;

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      const genAI = new GoogleGenAI({ apiKey });
      aiRef.current = genAI;
    }

    recognitionRef.current.onstart = () => {
      setIsListening(true);
      setStatus("Listening...");
    };

    recognitionRef.current.onend = () => {
      setIsListening(false);
      // Only change status to Analyzing if we actually got a result and are processing
      // Otherwise set back to Online
      setStatus(prev => prev === "Listening..." ? "Online" : prev);
    };

    recognitionRef.current.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript && transcript.trim().length > 1) {
        handleUserCommand(transcript);
      } else {
        setStatus("Online");
        speak("I'm sorry Rahul, I didn't catch that. Could you please repeat?");
      }
    };

    recognitionRef.current.onerror = (event: any) => {
      console.error("Speech recognition error", event.error);
      setIsListening(false);
      setStatus("Error Detected");
      speak("I encountered an error with the recognition system, Rahul.");
    };

    // Initial Greeting
    const timer = setTimeout(() => {
      if (!hasGreeted) {
        speak("System online. Welcome back, Rahul. I am JARVIS. How can I assist you today?");
        setHasGreeted(true);
      }
    }, 1000);

    return () => {
      clearTimeout(timer);
      if (recognitionRef.current) recognitionRef.current.stop();
      if (synthRef.current) synthRef.current.cancel();
    };
  }, []);

  const speak = useCallback((text: string) => {
    if (!synthRef.current) return;
    synthRef.current.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    
    const voices = synthRef.current.getVoices();
    const preferredVoice = voices.find(v => v.name.includes('Google') && v.lang.startsWith('en')) || voices[0];
    if (preferredVoice) utterance.voice = preferredVoice;
    
    utterance.pitch = 0.85;
    utterance.rate = 1.05;
    
    synthRef.current.speak(utterance);
  }, []);

  const handleUserCommand = async (transcript: string) => {
    if (!transcript || transcript.trim().length < 2) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      text: transcript,
      timestamp: new Date(),
    };
    setMessages(prev => [userMsg, ...prev]);
    setStatus("Analyzing...");

    try {
      if (!aiRef.current) {
        throw new Error("AI not initialized");
      }

      const response = await aiRef.current.models.generateContent({
        model: GEMINI_MODEL,
        contents: transcript,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
        },
      });

      const result: CommandResult = JSON.parse(response.text);
      
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        text: result.text,
        timestamp: new Date(),
      };
      setMessages(prev => [assistantMsg, ...prev]);
      
      setStatus("Online");
      speak(result.text);

      // Execute actions
      if (result.action && result.action.type !== 'none') {
        executeAction(result.action);
      }

    } catch (error) {
      console.error("AI Error:", error);
      setStatus("AI Error");
      const errorMsg = "I'm sorry, I couldn't process that command.";
      setMessages(prev => [{
        id: Date.now().toString(),
        role: 'assistant',
        text: errorMsg,
        timestamp: new Date(),
      }, ...prev]);
      speak(errorMsg);
    }
  };

  const executeAction = (action: any) => {
    const { type, payload } = action;
    
    switch (type) {
      case 'open':
        if (payload) {
          let url = payload;
          const commonSites: Record<string, string> = {
            'youtube': 'https://www.youtube.com',
            'google': 'https://www.google.com',
            'gmail': 'https://mail.google.com',
            'facebook': 'https://www.facebook.com',
            'twitter': 'https://www.twitter.com',
            'github': 'https://www.github.com',
            'notepad': 'https://onlinenotepad.org',
            'chrome': 'https://www.google.com/chrome'
          };
          
          const lowerPayload = payload.toLowerCase().trim();
          if (commonSites[lowerPayload]) {
            url = commonSites[lowerPayload];
          } else if (!url.startsWith('http')) {
            url = `https://${url}`;
          }

          setStatus(`Opening ${url}...`);
          const win = window.open(url, '_blank');
          if (!win) {
            setStatus("Popup Blocked!");
            speak("I tried to open the website, but your browser blocked the popup. Please enable popups for this site.");
          }
        }
        break;
      case 'search':
        if (payload) {
          setStatus(`Searching for ${payload}...`);
          window.open(`https://www.google.com/search?q=${encodeURIComponent(payload)}`, '_blank');
        }
        break;
      case 'time':
        const time = new Date().toLocaleTimeString();
        speak(`The current time is ${time}`);
        break;
      case 'date':
        const date = new Date().toLocaleDateString();
        speak(`Today's date is ${date}`);
        break;
      case 'music':
        setStatus("Playing simulation...");
        // In a real app we'd play a track, here we just simulate
        break;
      case 'whatsapp':
        if (payload) {
          setStatus(`Opening WhatsApp...`);
          window.open(`https://wa.me/?text=${encodeURIComponent(payload)}`, '_blank');
        }
        break;
      default:
        break;
    }
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
    } else {
      recognitionRef.current?.start();
    }
  };

  if (!isSupported) {
    return (
      <div className="min-h-screen bg-[#0D1117] text-[#E6EDF3] flex items-center justify-center p-8 font-mono">
        <div className="max-w-md text-center border border-[#00ADB5]/30 p-8 rounded-xl bg-[#161B22] shadow-xl">
          <VolumeX className="w-12 h-12 mx-auto mb-4 text-[#00ADB5]" />
          <h1 className="text-xl font-bold mb-4">Incompatible Browser</h1>
          <p className="text-[#E6EDF3]/70 mb-6">
            Jarvis Lite requires the Web Speech API, which is not supported in your current browser. 
            Please try using Google Chrome or Microsoft Edge.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0D1117] text-[#E6EDF3] font-mono flex flex-col overflow-hidden">
      {/* Header */}
      <header className="p-6 flex justify-between items-center border-b border-[#161B22] bg-[#161B22]/50 backdrop-blur-md z-20">
        <div className="flex items-center gap-3">
          <h1 className="text-lg tracking-widest font-bold text-[#E6EDF3]">JARVIS LITE <span className="text-[#00ADB5]">🤖</span></h1>
        </div>
        <div className="flex items-center gap-6 text-[11px] tracking-wider uppercase font-medium">
          <div className="flex items-center gap-2 text-[#E6EDF3]/60">
            <Clock className="w-3.5 h-3.5" />
            <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isListening ? 'bg-[#00ADB5] animate-pulse shadow-[0_0_8px_#00ADB5]' : 'bg-[#E6EDF3]/20'}`} />
            <span className={isListening ? 'text-[#00ADB5]' : 'text-[#E6EDF3]/40'}>
              {isListening ? 'Listening...' : isSpeaking ? 'Processing...' : 'Idle'}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 relative flex flex-col items-center justify-center p-6 gap-12">
        {/* Central Microphone Section */}
        <div className="z-10 flex flex-col items-center justify-center">
          <JarvisOrb isListening={isListening} isSpeaking={isSpeaking} toggleListening={toggleListening} />
          <div className="mt-4 text-[10px] tracking-[0.3em] uppercase font-bold text-[#E6EDF3]/40">
            {isListening ? 'Click to Deactivate' : 'Click to Command'}
          </div>
        </div>

        {/* Command Console Area */}
        <div className="z-10 w-full max-w-4xl flex flex-col bg-[#161B22] border border-[#E6EDF3]/10 rounded-xl shadow-2xl overflow-hidden h-[400px]">
          <div className="p-4 border-b border-[#E6EDF3]/5 bg-[#0D1117]/30 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[10px] tracking-widest uppercase font-bold text-[#00ADB5]">
              <Terminal className="w-3 h-3" />
              <span>Command Console</span>
            </div>
            <div className="text-[9px] text-[#E6EDF3]/30 uppercase tracking-tighter">System v4.2.0</div>
          </div>
          
          <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6 custom-scrollbar">
            <AnimatePresence initial={false}>
              {messages.length > 0 ? (
                messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div className={`max-w-[80%] p-4 rounded-xl text-sm leading-relaxed ${
                      msg.role === 'user' 
                        ? 'bg-[#00ADB5]/10 border border-[#00ADB5]/20 text-[#58A6FF]' 
                        : 'bg-[#0D1117] border border-[#E6EDF3]/10 text-[#E6EDF3]/90'
                    }`}>
                      <div className="flex items-center gap-2 mb-2 opacity-40 text-[9px] uppercase font-bold tracking-widest">
                        {msg.role === 'user' ? 'Rahul' : 'Jarvis'} • {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      {msg.text}
                    </div>
                  </motion.div>
                ))
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-[#E6EDF3]/10 gap-4">
                  <Command className="w-12 h-12" />
                  <p className="text-xs tracking-[0.2em] uppercase font-medium">Awaiting Neural Link, Rahul.</p>
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="p-4 border-t border-[#161B22] bg-[#161B22]/30 text-[9px] tracking-[0.2em] uppercase text-[#E6EDF3]/30 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <div className="w-1 h-1 bg-[#00ADB5] rounded-full" />
            <span>Core: Online</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-1 h-1 bg-[#00ADB5] rounded-full" />
            <span>Audio: Sync</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Search className="w-3 h-3" />
          <span>Engine: Gemini 3.0 Pro</span>
        </div>
      </footer>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #161B22;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #00ADB5;
        }
      `}} />
    </div>
  );
}
