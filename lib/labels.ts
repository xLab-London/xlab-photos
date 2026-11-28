import type { ActivityAction, JobStatus, JobType, ReviewReason } from "./types"

export const JOB_TYPE_LABEL: Record<JobType, string> = {
  upload: "Yükleme",
  thumbnail_generation: "Küçük Resim Oluşturma",
  rename: "Yeniden Adlandırma",
  move: "Taşıma",
  bulk_rename: "Toplu Yeniden Adlandırma",
  bulk_move: "Toplu Taşıma",
  bulk_metadata_update: "Toplu Metadata Güncelleme",
  migration_import: "Arşiv Aktarımı",
  upscale: "Çözünürlük Artırma",
}

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  queued: "Sırada",
  processing: "İşleniyor",
  completed: "Tamamlandı",
  completed_with_errors: "Hatalarla tamamlandı",
  failed: "Başarısız",
}

// Maps job status to the semantic token used for its badge dot / text.
export const JOB_STATUS_TONE: Record<JobStatus, "muted" | "brand" | "success" | "warning" | "destructive"> = {
  queued: "muted",
  processing: "brand",
  completed: "success",
  completed_with_errors: "warning",
  failed: "destructive",
}

export const REVIEW_REASON_LABEL: Record<ReviewReason, string> = {
  missing_company: "Şirket eksik",
  missing_event_name: "Etkinlik adı eksik",
  missing_date: "Tarih eksik",
  missing_instructor: "Eğitmen eksik",
  filename_conflict: "İsim çakışması",
  upload_failed: "Yükleme başarısız",
  storage_object_missing: "Depolama nesnesi bulunamadı",
  import_mapping_problem: "İçe aktarma eşleme sorunu",
  unknown_file_type: "Bilinmeyen dosya türü",
  thumbnail_generation_failed: "Küçük resim oluşturulamadı",
  missing_required_field: "Zorunlu alan eksik",
}

export const ACTIVITY_ACTION_LABEL: Record<ActivityAction, string> = {
  upload: "Yükleme",
  rename: "Yeniden Adlandırma",
  move: "Taşıma",
  tag_added: "Etiket Eklendi",
  tag_removed: "Etiket Kaldırıldı",
  collection_created: "Koleksiyon Oluşturuldu",
  collection_updated: "Koleksiyon Güncellendi",
  event_created: "Etkinlik Oluşturuldu",
  event_updated: "Etkinlik Güncellendi",
  favourite: "Favori Değişti",
  migration_completed: "Arşiv Aktarımı Tamamlandı",
  review_resolved: "İnceleme Çözüldü",
}
