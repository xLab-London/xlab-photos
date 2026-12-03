# Files and albums

A new archive starts with files and albums. No Google account, company, instructor, event or naming template is needed. Albums reuse the existing collection records and permissions; a file may belong to several albums. Removing an album membership never removes the original.

Settings → Optional features enables events and chooses company/instructor fields. Original filenames are the default. Template naming affects new uploads only when selected. Previously stored names, event IDs, physical storage keys and permissions are preserved. Existing installations get an explicit legacy presentation profile during migration; new workspaces use generic defaults. Disabling events hides creation/navigation and keeps authorized historical links readable.

Community has one archive and equal users. Cloud adds workspace roles, album grants, product quotas and billing. Shared feature preferences never grant access.

## Trash and recovery

Moving files to trash retains album/event relationships and all bytes. There is no automatic purge or age-based deletion. Trash continues to consume Cloud storage. Only management users (all Community users) can trash, restore or permanently delete. Permanent deletion requires typing DELETE and an independent, writable erasure journal.

The server commits an erasure intent before removing bytes. Interrupted permanent deletion must be retried; restoration of that item is blocked. A current journal entry is fsynced outside database snapshots and written to the object store's `erasure-journal/` prefix before any original or preview is removed. Erasure and backups share PostgreSQL advisory lock 700329118. Old backup copies expire under the configured retention policy.

**Restores must remain offline until erasures have been reapplied.** Retrieve the latest journal from the live independent object store, not the historical snapshot being restored. Keep its files separate from the restore destination. Set CURRENT_ERASURE_JOURNAL_ROOT to that directory, ADMIN_DATABASE_URL and media settings to the restored destination, and run `pnpm deletions:reapply --confirm-restored-target`. Rehearse against an isolated destination first. Protect and back up the journal itself; do not delete or roll it back with historical media. For local storage, keep the journal on independent protected storage, outside the restored data tree.

Bulk download streams a ZIP64 archive directly. Originals are never combined in server/browser memory or renamed in storage. Duplicate or unsafe names are normalized only within the ZIP.
