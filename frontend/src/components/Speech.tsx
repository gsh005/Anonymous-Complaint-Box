// On-device speech-to-text (spec 8.4) with Vosk compiled to WebAssembly (vosk-browser, self-hosted).
// Audio stays in memory, goes only to the local recognizer and is discarded. The Web Speech API's
// recognition is never used because most browsers send that audio to a cloud service.
import * as React from "react"
import { Mic, MicOff, Volume2 } from "lucide-react"
import { Button, Notice } from "@/components/ui"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"

export function SpeechInput({ lang, onText }: { lang: string; onText: (t: string) => void }) {
  const s = useSession()
  const { t } = useI18n()
  const [state, setState] = React.useState<"idle" | "loading" | "listening" | "error">("idle")
  const [partial, setPartial] = React.useState("")
  const [err, setErr] = React.useState<string | null>(null)
  const stopRef = React.useRef<() => void>(() => {})
  const available = s.config?.speech_models?.includes(lang)

  React.useEffect(() => () => stopRef.current(), [])

  async function start() {
    setErr(null); setState("loading")
    try {
      const { createModel } = await import("vosk-browser")
      const model = await createModel(`/models/vosk-${lang}.tar.gz`)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      const ctx = new AudioContext()
      const rec = new model.KaldiRecognizer(ctx.sampleRate)
      rec.on("result", (m: any) => { const txt = m.result?.text; if (txt) onText(txt); setPartial("") })
      rec.on("partialresult", (m: any) => setPartial(m.result?.partial ?? ""))
      const src = ctx.createMediaStreamSource(stream)
      const node = ctx.createScriptProcessor(4096, 1, 1)
      node.onaudioprocess = (e) => { try { rec.acceptWaveform(e.inputBuffer) } catch { /* ignore */ } }
      src.connect(node); node.connect(ctx.destination)
      stopRef.current = () => {
        stream.getTracks().forEach(tr => tr.stop())
        node.disconnect(); src.disconnect(); ctx.close().catch(() => {})
        try { rec.retrieveFinalResult(); setTimeout(() => { rec.remove(); model.terminate() }, 400) } catch { /* ignore */ }
        setState("idle")
      }
      setState("listening")
    } catch (e) {
      setErr(String((e as Error)?.message ?? e)); setState("error")
    }
  }

  if (!available)
    return <Notice tone="info" icon={<MicOff className="size-5 text-accent-bright" />}>{t("form.no_speech", { lang })}</Notice>

  return (
    <div className="space-y-2">
      {state === "listening"
        ? <Button type="button" variant="destructive" onClick={() => stopRef.current()}><MicOff className="size-4" /> {t("form.stop")}</Button>
        : <Button type="button" variant="secondary" onClick={start} loading={state === "loading"}><Mic className="size-4" /> {t("form.speak")}</Button>}
      {partial && <p className="text-sm italic text-muted-foreground">{partial}…</p>}
      <p className="text-xs text-muted-foreground">{t("form.speech_note")}</p>
      {err && <Notice tone="danger">{err}</Notice>}
    </div>
  )
}

export function ReadBack({ text, lang }: { text: string; lang: string }) {
  const { t } = useI18n()
  const [fallback, setFallback] = React.useState(false)
  function speak() {
    const synth = window.speechSynthesis
    const voices = synth?.getVoices() ?? []
    // Only on-device voices (spec 8.2): voice.localService === true
    const v = voices.find(v => v.localService && v.lang.toLowerCase().startsWith(lang)) ?? null
    if (!synth || !v || !text) { setFallback(true); return }
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.voice = v; u.lang = v.lang
    synth.speak(u)
  }
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" onClick={speak} disabled={!text}><Volume2 className="size-4" /> {t("form.read_back")}</Button>
      <p className="text-xs text-muted-foreground">{t("form.headphones")}</p>
      {fallback && <Notice tone="info">{t("form.no_voice")}</Notice>}
    </div>
  )
}
