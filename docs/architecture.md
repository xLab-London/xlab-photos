# Architecture

Next.js serves the UI and authenticated APIs. Better Auth stores identities, credentials and sessions in PostgreSQL. Archive queries use a separate non-owner role with forced row-level security. Each transaction sets the verified user and archive context locally and clears it on commit or rollback.

The public edition allows every archive member to perform the same operations. It enforces one archive at the database boundary. Private Cloud builds replace access adapters and add policies for tenant roles, collection grants and capacity. No global profile role authorizes access in Cloud.

Binary files live in local storage or a private S3-compatible bucket. Database records contain stable storage keys. Human-readable filenames and virtual collections are metadata. Signed URLs are time limited and issued after archive authorization.

An upload reserves a pending record, receives a signed write URL, then verifies the object's size before marking it ready. The ready transition and thumbnail outbox entry are one transaction. The worker dispatches durable pg-boss jobs, retries transient errors and writes separate derivatives. Aborting an already-ready asset never deletes its original.

Google Drive is an optional import source. A normal installation does not require Drive credentials. The workbook importer remains an operator tool; a browser Picker/OAuth import flow is future work.
