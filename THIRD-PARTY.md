# Third-party components / Componenti di terzi

PiGreco Posta is licensed under the AGPL-3.0 (see [LICENSE](LICENSE)). It bundles or uses the following components, each under its own license.

## Bundled in this repository

| Component | Path | License |
|---|---|---|
| [PHPMailer](https://github.com/PHPMailer/PHPMailer) | `webmail/phpmailer/` (without the `get_oauth_token.php` example) | LGPL-2.1 (`webmail/phpmailer/LICENSE`) |
| [Font Awesome Free 6.4.0](https://fontawesome.com) | `webmail/fontawesome/` | Icons CC BY 4.0, fonts SIL OFL 1.1, code MIT ([details](https://fontawesome.com/license/free)) |
| [DOMPurify 3.2.4](https://github.com/cure53/DOMPurify) | `webmail/vendor/dompurify/` | Apache-2.0 or MPL-2.0 (`webmail/vendor/dompurify/LICENSE`) |
| [QR Code Generator 1.4.4](https://github.com/kazuhikoarase/qrcode-generator) (Kazuhiko Arase) | `webmail/vendor/qrcode-generator/` | MIT (`webmail/vendor/qrcode-generator/LICENSE`) |
| FatturaPA stylesheet `FS122.xsl` 1.2.2 ("Foglio di stile FatturaPA ordinaria", [Agenzia delle Entrate / fatturapa.gov.it](https://www.fatturapa.gov.it/it/norme-e-regole/documentazione-fattura-elettronica/formato-fatturapa/)) | `webmail/lib/fatturapa/` | Published by the Italian Revenue Agency for displaying electronic invoices; unchanged |

## Installed in the Docker images (not redistributed in this repository)

| Component | Image | License |
|---|---|---|
| PHP, Apache httpd | `php:8.3-apache` | PHP License 3.01, Apache 2.0 |
| MySQL Community Server | `mysql:8.0` | GPL-2.0 |
| Dovecot | `debian:bookworm-slim` (`dovecot-imapd`) | MIT and LGPL-2.1 |
| isync / mbsync | `debian:bookworm-slim` (`isync`) | GPL-2.0-or-later |
| Python 3 | Debian package | PSF License |
| [oletools](https://github.com/decalage2/oletools) 0.60.2, [olefile](https://github.com/decalage2/olefile) 0.47 | PyPI, webmail image (`/opt/oletools`) | BSD-2-Clause |
| [pyparsing](https://github.com/pyparsing/pyparsing) 3.3.4, [colorclass](https://github.com/matthewdeanmartin/colorclass) 2.2.2 | PyPI, webmail image (`/opt/oletools`) | MIT |
