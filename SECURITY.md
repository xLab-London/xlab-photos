# Security

Report vulnerabilities privately through the repository's GitHub security advisory form. Do not attach user data, passwords, signed links, private media or environment files to public issues.

Production installs require HTTPS, private media storage and separate runtime, auth, queue and maintenance database credentials. The web application must not receive ADMIN_DATABASE_URL. Back up PostgreSQL, media and the required secrets, and verify restoration into an isolated installation.
