import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpenCheck,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Send,
  X
} from "lucide-react";
import { AuthRole } from "../types";

export interface RaporChatbotProps {
  authToken: string;
  userRole: AuthRole;
  userName: string;
  activeClass: string;
  activeParalel: string;
  contextSummary?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  isError?: boolean;
  retryPrompt?: string;
}

function createSessionToken(): string {
  return `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatMessageParagraphs(text: string): React.ReactNode {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        // Render bold **segments** safely as React <strong> elements without innerHTML
        const renderInlineBold = (input: string) => {
          const parts = input.split(/(\*\*[^*]+\*\*)/g);
          return parts.map((part, pIdx) => {
            if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
              return (
                <strong key={pIdx} className="font-bold">
                  {part.slice(2, -2)}
                </strong>
              );
            }
            return <React.Fragment key={pIdx}>{part}</React.Fragment>;
          });
        };

        const bulletMatch = trimmed.match(/^([-*•]|\d+\.)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-bold text-indigo-600 dark:text-indigo-400 shrink-0 select-none">
                {bulletMatch[1] === "-" || bulletMatch[1] === "*" ? "•" : bulletMatch[1]}
              </span>
              <span className="flex-1 break-words">{renderInlineBold(bulletMatch[2])}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="break-words">
            {renderInlineBold(line)}
          </p>
        );
      })}
    </div>
  );
}

export default function RaporChatbot({
  authToken,
  userRole,
  userName,
  activeClass,
  activeParalel,
  contextSummary
}: RaporChatbotProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createSessionToken());
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);

  const welcomeMessage: ChatMessage = useMemo(
    () => ({
      id: "welcome-msg",
      role: "model",
      timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      text:
        userRole === "murid"
          ? `Halo ${userName}! Saya Asisten AI Rapor Merdeka. Tanyakan apa saja tentang cara membaca nilai rapor, predikat, deskripsi capaian kompetensi, atau cetak rapor Anda.`
          : `Halo ${userName}! Saya Asisten AI khusus e-Rapor Kurikulum Merdeka SD yang dibekali Panduan Pembelajaran & Asesmen (PPA) 2025, Kokurikuler (8 DPL & 7 KAIH), dan Capaian Pembelajaran (CP) Kepka BSKAP No. 046/H/KR/2025. Saya siap membantu seputar CP/TP & KKTP, aturan asesmen, pembobotan nilai, Katrol Nilai, Leger, Cetak Rapor, serta Dapodik.`
    }),
    [userName, userRole]
  );

  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setMessages((prev) => (prev.length === 1 && prev[0].id === "welcome-msg" ? [welcomeMessage] : prev));
  }, [welcomeMessage]);

  useEffect(() => {
    if (!isOpen) return;
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, isSending, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  const quickPrompts = useMemo(() => {
    if (userRole === "murid") {
      return [
        "Bagaimana cara membaca nilai dan deskripsi rapor saya?",
        "Apa arti predikat A, B, C, dan D di rapor?",
        "Bagaimana cara mengunduh atau mencetak rapor?"
      ];
    }
    return [
      `Ringkas progres kesiapan rapor Kelas ${activeClass} & Dapodik saat ini`,
      "Aturan asesmen & deskripsi rapor menurut PPA 2025",
      "Ringkas CP SD (Fase A–C) sesuai Kepka BSKAP 046/2025",
      "Skala predikat Kokurikuler (8 DPL & 7 KAIH) Kelas I–III vs IV–VI",
      "Kapan sebaiknya pakai fitur Katrol Nilai?",
      "Apa urutan kirim Matev dan Nilai Rapor ke Dapodik?"
    ];
  }, [userRole, activeClass]);

  const sendMessage = async (rawPrompt: string) => {
    const clean = rawPrompt.trim();
    if (!clean || isSending) return;

    const nowTime = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text: clean,
      timestamp: nowTime
    };

    const historySnapshot = messages
      .filter((m) => m.id !== "welcome-msg" && !m.isError)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setIsSending(true);

    const streamMsgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let hasInsertedStreamMsg = false;
    let accumulatedText = "";

    const upsertAssistantMessage = (text: string, isError = false) => {
      const replyTime = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
      if (!hasInsertedStreamMsg) {
        hasInsertedStreamMsg = true;
        setMessages((prev) => [
          ...prev,
          {
            id: streamMsgId,
            role: "model",
            text,
            timestamp: replyTime,
            ...(isError ? { isError: true, retryPrompt: clean } : {})
          }
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId
              ? {
                  ...m,
                  text,
                  timestamp: replyTime,
                  isError,
                  ...(isError ? { retryPrompt: clean } : {})
                }
              : m
          )
        );
      }
    };

    try {
      const resp = await fetch("/api/gemini-rapor-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream, application/json",
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          message: clean,
          sessionId,
          stream: true,
          clientHistory: historySnapshot,
          contextSummary:
            userRole !== "murid"
              ? `Kelas aktif di layar: Kelas ${activeClass} (Paralel: ${activeParalel}).\n${contextSummary || ""}`
              : undefined
        })
      });

      const contentType = String(resp.headers.get("content-type") || "").toLowerCase();

      if (!resp.ok || contentType.includes("application/json")) {
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data.status !== "success" || !data.reply) {
          const errMsg =
            data?.message ||
            `Terjadi gangguan saat menghubungi Asisten AI (HTTP ${resp.status}).`;
          upsertAssistantMessage(errMsg, true);
          return;
        }
        upsertAssistantMessage(String(data.reply), false);
        return;
      }

      if (!resp.body) {
        upsertAssistantMessage("Respons streaming tidak tersedia dari server.", true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let sseBuffer = "";
      let streamErrorMsg: string | null = null;
      let streamDoneReply: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        let newlineIdx: number;
        while ((newlineIdx = sseBuffer.indexOf("\n")) !== -1) {
          const rawLine = sseBuffer.slice(0, newlineIdx).replace(/\r$/, "");
          sseBuffer = sseBuffer.slice(newlineIdx + 1);

          if (!rawLine || rawLine.startsWith(":")) continue;
          if (!rawLine.startsWith("data:")) continue;

          const jsonPayload = rawLine.slice(5).trim();
          if (!jsonPayload) continue;
          try {
            const parsed = JSON.parse(jsonPayload);
            if (parsed.type === "delta" && typeof parsed.text === "string" && parsed.text) {
              accumulatedText += parsed.text;
              upsertAssistantMessage(accumulatedText, false);
            } else if (parsed.type === "done" && typeof parsed.reply === "string") {
              streamDoneReply = parsed.reply;
              upsertAssistantMessage(parsed.reply, false);
            } else if (parsed.type === "error") {
              streamErrorMsg = parsed.message || "Terjadi gangguan pada layanan Asisten AI.";
            }
          } catch {
            // Ignore malformed SSE fragment
          }
        }
      }

      if (streamErrorMsg) {
        upsertAssistantMessage(streamErrorMsg, true);
      } else if (!accumulatedText.trim() && !streamDoneReply) {
        upsertAssistantMessage("Asisten AI tidak mengembalikan jawaban. Silakan klik Coba Lagi.", true);
      }
    } catch (err: any) {
      upsertAssistantMessage(
        `Koneksi ke server AI gagal (${err?.message || "network error"}). Pastikan server aktif lalu coba lagi.`,
        true
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleResetChat = async () => {
    const oldSessionId = sessionId;
    const nextSessionId = createSessionToken();
    setSessionId(nextSessionId);
    setMessages([welcomeMessage]);
    setInputText("");
    try {
      await fetch("/api/gemini-rapor-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ reset: true, sessionId: oldSessionId })
      });
    } catch {
      // Ignore cleanup errors on reset
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputText);
    }
  };

  return (
    <div id="rapor-ai-chatbot-root" className="no-print">
      {/* Floating Launcher Button */}
      {!isOpen && (
        <button
          id="rapor-chatbot-open-btn"
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-[60] flex items-center gap-2.5 px-4 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg border border-indigo-500 transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          aria-label="Buka Asisten AI Khusus Rapor"
          title="Tanya Asisten AI Khusus e-Rapor"
        >
          <MessageSquareText className="w-5 h-5 shrink-0" />
          <span className="text-xs font-extrabold whitespace-nowrap">Tanya AI Rapor</span>
        </button>
      )}

      {/* Multi-turn Chat Drawer */}
      {isOpen && (
        <section
          id="rapor-chatbot-drawer"
          aria-label="Asisten AI Khusus e-Rapor"
          className="fixed inset-x-3 bottom-3 sm:inset-auto sm:right-5 sm:bottom-5 z-[70] w-auto sm:w-[410px] md:w-[430px] h-[min(78vh,620px)] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <header className="px-4 py-3 bg-indigo-600 dark:bg-indigo-700 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="p-1.5 rounded-lg bg-white/15 shrink-0">
                <BookOpenCheck className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-xs font-extrabold tracking-tight truncate">
                  Asisten AI Rapor Merdeka
                </h3>
                <p className="text-[11px] text-indigo-100 truncate">
                  Khusus Rapor · Penilaian · Leger · Dapodik
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetChat}
                disabled={isSending}
                className="p-1.5 rounded-lg hover:bg-white/15 text-indigo-100 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                title="Mulai Percakapan Baru"
                aria-label="Reset Percakapan"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-indigo-100 hover:text-white transition-colors cursor-pointer"
                title="Tutup Obrolan"
                aria-label="Tutup Obrolan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Scrollable Message Thread */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50 dark:bg-slate-950/60"
          >
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs ${
                      isUser
                        ? "bg-indigo-600 text-white rounded-br-sm"
                        : msg.isError
                        ? "bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-bl-sm"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm shadow-2xs"
                    }`}
                  >
                    {msg.isError ? (
                      <div className="space-y-2">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                          <span>{msg.text}</span>
                        </div>
                        {msg.retryPrompt && (
                          <button
                            type="button"
                            onClick={() => void sendMessage(msg.retryPrompt!)}
                            className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Coba Lagi
                          </button>
                        )}
                      </div>
                    ) : (
                      formatMessageParagraphs(msg.text)
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[10px] font-mono tabular-nums text-slate-400">
                    {isUser ? "Anda" : "Asisten AI"} · {msg.timestamp}
                  </span>
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start">
                <div className="rounded-2xl rounded-bl-sm px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 shadow-2xs">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                  <span>Menyusun jawaban seputar rapor...</span>
                </div>
              </div>
            )}

            {/* Quick Starter Suggestions on Turn 1 */}
            {messages.length <= 1 && !isSending && (
              <div className="pt-2 space-y-1.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block px-1">
                  Contoh pertanyaan cepat:
                </span>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="text-left px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(inputText);
            }}
            className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-end gap-2 shrink-0"
          >
            <textarea
              ref={inputRef}
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSending}
              placeholder="Tulis pertanyaan tentang rapor, nilai, TP, atau Dapodik..."
              className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-indigo-500 disabled:opacity-60"
            />
            <button
              id="rapor-chatbot-send-btn"
              type="submit"
              disabled={isSending || !inputText.trim()}
              className="h-10 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
              aria-label="Kirim Pesan"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
