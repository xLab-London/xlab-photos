"use client"

import { useEffect, useMemo, useState } from "react"
import { CheckCircle2, CloudUpload } from "lucide-react"
import type { StorageStatus } from "@/lib/storage/status"
import { useData } from "@/components/data-provider"
import { PageHeader } from "@/components/page-header"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FieldDefinitions } from "@/components/settings/field-definitions"
import { generateDisplayFilename } from "@/lib/assets"
import { formatCount } from "@/lib/format"

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-lg font-semibold tabular-nums">{typeof value === "number" ? formatCount(value) : value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  )
}

export function SettingsView({ storageStatus }: { storageStatus: StorageStatus }) {
  const { events, tags, namingRules, setNamingRules } = useData()
  const [archiveStats, setArchiveStats] = useState({ photos: 0, videos: 0, total: 0, companies: 0 })

  useEffect(() => {
    void import("@/lib/actions/data").then(({ getDashboardStatsAction }) =>
      getDashboardStatsAction()
        .then((s) =>
          setArchiveStats({
            photos: s.photos,
            videos: s.videos,
            total: s.photos + s.videos,
            companies: s.companies,
          }),
        )
        .catch(console.error),
    )
  }, [events.length, tags.length])

  const sampleName = generateDisplayFilename({
    event: { company: "Örnek A.Ş.", event_name: "Takım Günü", start_date: "2026-09-17", instructor: "Ayşe Demir" },
    sequence: 1,
    extension: "jpg",
    rules: namingRules,
  })

  return (
    <div>
      <PageHeader title="Ayarlar" description="Arşiv, adlandırma kuralları, etiketler ve depolama yapılandırması." />

      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <Section title="Arşiv" description="Veritabanı kaynaklı arşiv istatistikleri.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Etkinlik" value={events.length} />
            <Stat label="Şirket" value={archiveStats.companies} />
            <Stat label="Toplam öğe" value={archiveStats.total} />
            <Stat label="Fotoğraf" value={archiveStats.photos} />
            <Stat label="Video" value={archiveStats.videos} />
            <Stat label="Etiket" value={tags.length} />
          </div>
        </Section>

        {/* Naming rules */}
        <Section title="Adlandırma Kuralları" description="Yüklenen dosyalara uygulanan standart görünen ad şablonu.">
          <div className="flex flex-col gap-4">
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Şablon</p>
              <code className="block rounded-md bg-muted px-3 py-2 text-xs">{namingRules.template}</code>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Sıra numarası basamağı</p>
                <p className="text-xs text-muted-foreground">Sıfır ile doldurulan sıra uzunluğu.</p>
              </div>
              <Select
                value={String(namingRules.sequencePadding)}
                onValueChange={(v) => setNamingRules({ ...namingRules, sequencePadding: Number(v) })}
                items={{ "2": "2", "3": "3", "4": "4", "5": "5" }}
              >
                <SelectTrigger size="sm" className="h-8 w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["2", "3", "4", "5"].map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Eğitmeni dahil et</p>
                <p className="text-xs text-muted-foreground">Dosya adına eğitmen bilgisini ekler.</p>
              </div>
              <Switch
                checked={namingRules.includeInstructor}
                onCheckedChange={(v) => setNamingRules({ ...namingRules, includeInstructor: Boolean(v) })}
              />
            </div>
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Örnek görünen ad</p>
              <code className="block rounded-md bg-muted px-3 py-2 font-mono text-xs text-foreground">{sampleName}</code>
            </div>
            <p className="text-xs text-muted-foreground">
              Görünen ad yalnızca veritabanındaki display_filename alanını değiştirir; depolanan dosya hiçbir zaman
              yeniden adlandırılmaz.
            </p>
          </div>
        </Section>

        <Section
          title="Custom fields"
          description="Event and asset fields for this workspace. Company and Instructor are seeded from the previous fixed columns."
        >
          <FieldDefinitions />
        </Section>

        {/* Tags */}
        <Section title="Etiketler" description={`Arşivde tanımlı ${tags.length} etiket.`}>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t} className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                {t}
              </span>
            ))}
          </div>
        </Section>

        {/* Storage */}
        <Section title="Depolama" description="Bağlantı durumu yalnızca gösterilir. Gizli değerler açığa çıkarılmaz.">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <span
                className={`flex size-10 items-center justify-center rounded-md ${
                  storageStatus.configured ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
                }`}
              >
                <CloudUpload className="size-5" />
              </span>
              <div className="flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  {storageStatus.provider}
                  {storageStatus.configured ? (
                    <span className="inline-flex items-center gap-1 text-success">
                      <CheckCircle2 className="size-3.5" /> Bağlı
                    </span>
                  ) : (
                    <span className="text-warning">Bağlantı bekleniyor</span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">Bucket: {storageStatus.bucket}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Stat label="Orijinal öğe" value={archiveStats.total} />
              <Stat label="Küçük resim" value="İmzalı önizleme" />
              <Stat label="Türev (upscale vb.)" value={0} />
            </div>
            <p className="text-xs text-muted-foreground">
              Arşiv genel erişime açık değildir; özel bir bucket kullanılır. Önizlemeler imzalı URL&apos;ler üzerinden
              sunulur. Kimlik bilgileri sunucu tarafı ortam değişkenlerinde saklanır ve tarayıcıya hiçbir zaman
              gönderilmez.
            </p>
          </div>
        </Section>

        {/* Import */}
        <Section
          title="İçe Aktarma"
          description="Google Drive yalnızca geçmiş arşivin tek seferlik aktarımı için bir kaynaktır; uygulama çalışma zamanında kullanılmaz."
        >
          <div className="flex flex-col gap-3">
            <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Geliştirici CLI</p>
              <p className="mt-1">
                Aktarım yalnızca <code className="text-foreground">pnpm migrate:drive --excel …</code> ile çalışır.
                Google anahtarları sunucu ortamındadır (<code className="text-foreground">NEXT_PUBLIC_*</code> yok).
                Drive salt okunurdur; katalog xlsx repoya eklenmez.
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              Aktarım sırasında Drive üzerindeki adlar değiştirilmez. Görünen adlar uygulama adlandırma kurallarıyla
              üretilir.
            </p>
          </div>
        </Section>
      </div>
    </div>
  )
}
