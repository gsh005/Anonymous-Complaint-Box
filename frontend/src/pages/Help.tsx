import { Link } from "react-router-dom"
import { HeartHandshake, Phone, Scale, ShieldAlert, Siren, UserRound, Wifi } from "lucide-react"
import { buttonVariants, Card, Notice, SectionTitle } from "@/components/ui"
import { useI18n } from "@/lib/i18n"

// National numbers verified Dec 2026 (antiragging.in, PIB / MoHFW). Campus contacts are placeholders:
// the college fills them in (ccb/web docs: "Before going live").
const NUMBERS = [
  { icon: Siren, name: "help.n_emergency", num: "112", note: "help.n_emergency_d" },
  { icon: ShieldAlert, name: "help.n_ragging", num: "1800-180-5522", note: "help.n_ragging_d" },
  { icon: HeartHandshake, name: "help.n_women", num: "181", note: "help.n_women_d" },
  { icon: Phone, name: "help.n_mind", num: "14416", note: "help.n_mind_d" },
]

export default function Help() {
  const { t } = useI18n()
  return (
    <div className="space-y-10">
      <SectionTitle eyebrow={t("help.eyebrow")} title={t("help.title")}>{t("help.lead")}</SectionTitle>
      <Notice tone="danger" icon={<Siren className="size-5 text-red-300" />} title={t("help.danger_t")}>{t("help.danger_b")}</Notice>

      <div className="grid gap-4 sm:grid-cols-2">
        {NUMBERS.map(n => (
          <Card key={n.num} className="flex gap-4">
            <n.icon className="mt-1 size-6 shrink-0 text-accent-bright" />
            <div>
              <p className="font-semibold">{t(n.name)}</p>
              <a href={`tel:${n.num.replaceAll("-", "")}`} className="font-display text-2xl font-semibold text-accent-bright hover:underline">{n.num}</a>
              <p className="text-sm text-muted-foreground">{t(n.note)}</p>
            </div>
          </Card>))}
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <Scale className="size-6 text-accent-bright" />
          <h2 className="text-xl font-semibold">{t("help.icc_t")}</h2>
          <p className="text-muted-foreground">{t("help.icc_b")}</p>
          <ul className="list-disc space-y-1 pl-5 text-[15px]">
            <li>{t("help.icc_1")}</li><li>{t("help.icc_2")}</li><li>{t("help.icc_3")}</li>
          </ul>
          <p className="rounded-lg border border-dashed border-border-strong p-3 text-sm text-muted-foreground">{t("help.icc_contact")}</p>
        </Card>
        <Card className="space-y-3">
          <UserRound className="size-6 text-accent-bright" />
          <h2 className="text-xl font-semibold">{t("help.anon_t")}</h2>
          <ul className="space-y-2 text-[15px]">
            {["help.anon_1", "help.anon_2", "help.anon_3", "help.anon_4", "help.anon_5"].map(k => <li key={k} className="flex gap-2"><Wifi className="mt-1 size-4 shrink-0 text-muted-foreground" />{t(k)}</li>)}
          </ul>
        </Card>
      </section>

      <Card className="flex flex-wrap items-center gap-4">
        <p className="flex-1 text-muted-foreground">{t("help.cta")}</p>
        <Link to="/submit" className={buttonVariants()}>{t("home.cta_file")}</Link>
      </Card>
    </div>
  )
}
