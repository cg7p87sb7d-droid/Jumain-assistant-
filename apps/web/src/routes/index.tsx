import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { sendChatMessage, transcribeAudio } from "@/api/generated";
import { unwrap } from "@/api/unwrap";
import { speak, speechSupported, stopSpeaking } from "@/chat/speech";

type ChatEntry = { role: "user" | "assistant"; text: string };

type Phase = "idle" | "recording" | "transcribing" | "thinking";

const PHASE_LABEL: Record<Exclude<Phase, "idle">, string> = {
  recording: "Je vous écoute…",
  transcribing: "Je note votre question…",
  thinking: "Jumain réfléchit…",
};

const Jumain = () => {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);

  const conversationId = useRef<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const listEnd = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entries, phase]);

  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
      stopSpeaking();
    },
    []
  );

  const ask = useCallback(
    async (message: string) => {
      const question = message.trim();
      if (question === "" || phase === "thinking") {
        return;
      }
      stopSpeaking();
      setError(null);
      setEntries((previous) => [...previous, { role: "user", text: question }]);
      setPhase("thinking");
      try {
        const reply = await unwrap(
          sendChatMessage({
            body: { message: question, conversation_id: conversationId.current },
            throwOnError: true,
          })
        );
        conversationId.current = reply.conversation_id;
        setEntries((previous) => [...previous, { role: "assistant", text: reply.reply }]);
        setPhase("idle");
        if (voiceOn) {
          speak(reply.reply);
        }
      } catch (cause) {
        setPhase("idle");
        setError(cause instanceof Error ? cause.message : "Jumain n'a pas pu répondre.");
      }
    },
    [phase, voiceOn]
  );

  const transcribeAndAsk = useCallback(async () => {
    const blob = new Blob(chunks.current, { type: recorder.current?.mimeType ?? "audio/webm" });
    recorder.current = null;
    if (blob.size === 0) {
      setPhase("idle");
      setError("Je n'ai rien entendu : appuyez sur le micro et parlez.");
      return;
    }
    try {
      const { text } = await unwrap(
        transcribeAudio({ body: { audio: blob }, throwOnError: true })
      );
      if (text === "") {
        setPhase("idle");
        setError("Je n'ai pas compris : répétez plus fort ou écrivez votre question.");
        return;
      }
      await ask(text);
    } catch (cause) {
      setPhase("idle");
      setError(cause instanceof Error ? cause.message : "La transcription a échoué.");
    }
  }, [ask]);

  const startRecording = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : undefined;
      const next = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunks.current = [];
      next.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.current.push(event.data);
        }
      };
      next.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setPhase("transcribing");
        void transcribeAndAsk();
      };
      next.start();
      recorder.current = next;
      setPhase("recording");
    } catch {
      setError("Le micro est indisponible : autorisez-le, ou écrivez votre question.");
    }
  }, [transcribeAndAsk]);

  const stopRecording = useCallback(() => {
    recorder.current?.stop();
  }, []);

  const busy = phase !== "idle";
  const recording = phase === "recording";

  return (
    <main className="mx-auto flex min-h-full w-full max-w-2xl flex-col p-4">
      <header className="flex items-center justify-between py-2">
        <div>
          <h1 className="text-2xl font-semibold">Jumain</h1>
          <p className="text-sm text-gray-500">Votre assistant, à la voix.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopSpeaking();
            setVoiceOn((on) => !on);
          }}
          className="rounded-full border px-3 py-1 text-sm"
          aria-pressed={voiceOn}
        >
          {voiceOn ? "🔊 Voix activée" : "🔇 Voix coupée"}
        </button>
      </header>

      <section className="flex flex-1 flex-col gap-3 overflow-y-auto py-4" aria-live="polite">
        {entries.length === 0 ? (
          <p className="mt-16 text-center text-gray-500">
            Appuyez sur le micro et posez votre question.
          </p>
        ) : (
          entries.map((entry, index) => (
            <div
              key={index}
              className={
                entry.role === "user"
                  ? "self-end max-w-[85%] rounded-2xl bg-blue-600 px-4 py-2 text-white"
                  : "self-start max-w-[85%] rounded-2xl bg-gray-100 px-4 py-2 text-gray-900"
              }
            >
              {entry.text}
            </div>
          ))
        )}
        {busy && <p className="self-start text-sm text-gray-400">{PHASE_LABEL[phase]}</p>}
        <div ref={listEnd} />
      </section>

      {error !== null && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <form
        className="flex items-center gap-2 border-t pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(draft);
          setDraft("");
        }}
      >
        {!speechSupported() && (
          <p className="w-full pb-1 text-xs text-gray-400">
            La lecture vocale n'est pas disponible sur ce navigateur.
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => (recording ? stopRecording() : void startRecording())}
          className={
            recording
              ? "flex h-14 w-14 shrink-0 animate-pulse items-center justify-center rounded-full bg-red-600 text-2xl text-white disabled:opacity-50"
              : "flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-600 text-2xl text-white disabled:opacity-50"
          }
          aria-label={recording ? "Arrêter l'enregistrement" : "Parler à Jumain"}
        >
          {recording ? "■" : "🎙️"}
        </button>
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="…ou écrivez votre question ici"
          className="w-full rounded-full border px-4 py-2"
        />
        <button
          type="submit"
          disabled={busy || draft.trim() === ""}
          className="shrink-0 rounded-full bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          Envoyer
        </button>
      </form>
    </main>
  );
};

export const Route = createFileRoute("/")({
  component: Jumain,
});
