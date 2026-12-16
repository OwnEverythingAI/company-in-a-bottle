# ACCESS — usage guidelines and operating rules

`company-in-a-bottle` reads public web pages and user-provided documents, and produces inference about companies. These guidelines are operational rules for anyone running, hosting, or extending it. The Apache-2.0 license governs the code; these guidelines govern the behavior of the tool and its users.

## Crawling rules

- **Public, unauthenticated pages only.** Never log in, never bypass paywalls or CAPTCHAs, never reuse credentials.
- **Honor robots.txt and `noindex`/`noarchive` directives.** Back off on HTTP 429 and respect `Retry-After`.
- **Rate-limit and identify.** The crawler sends an honest user agent with a contact URL and keeps request rates polite.
- **Prefer sitemaps and official APIs** when available.

## Data rules

- **Companies, never people.** The pipeline does not record individual names, emails, photos, or social profiles — even public ones. Personal data is out of scope by design.
- **Facts, not copies.** Output is extracted, restructured entries with short attributed quotes and source links. The tool does not mirror or republish sites or documents.
- **Public sources only.** Nothing behind authentication, nothing from private or paid sources.

## Epistemic rules

- Every record carries a badge: `cited` (exact source reference), `inferred` (stated basis and confidence), or `gap`.
- Inferences are never presented as company-confirmed facts.
- Third-party bottles are private by default, never auto-published, and watermarked: **"UNOFFICIAL MIRROR — inferred from public sources. Not affiliated with, or endorsed by, the company. Contains model inference."**
- No third-party logos are reproduced. Company names are used descriptively only.
- Nothing writes to any external system without human review; every record is a proposal until accepted.

## Opt-out

Site operators who do not want their public pages processed can contact the repository maintainers (see the repo's security/contact policy) or set a `bottle: off` directive in their robots.txt comments; requests are honored.

## Marketing

Bottled third-party companies are not used in marketing materials. Any public gallery or showcase includes only the maintainers' own companies or companies that have explicitly consented.

## Default is self

The intended and default use case is bottling **your own** company: compiling your own public footprint into your own workspace. Everything else is a power feature governed by the rules above.
