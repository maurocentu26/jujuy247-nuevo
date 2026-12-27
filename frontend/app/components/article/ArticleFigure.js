import { creditLabel, splitCaptionCredit } from '../../../lib/image-credit.mjs';
import { mediaAssetUrl } from '../../../lib/media-url.mjs';

// Foto dentro del cuerpo de la nota. El texto entre comillas del Markdown
// (![](url "Epígrafe | Crédito")) se muestra como epígrafe y crédito.
export default function ArticleFigure({ node, title, alt, src, ...props }) {
  const fromTitle = splitCaptionCredit(title);
  const fromAlt = splitCaptionCredit(alt);
  const caption = fromTitle.caption || fromAlt.caption;
  const credit = creditLabel(fromTitle.credit || fromAlt.credit);

  return (
    <span className="article-figure">
      <img {...props} src={mediaAssetUrl(src, 1200) || src} alt={caption} loading="lazy" decoding="async" />
      {caption ? <span className="article-figure-caption">{caption}</span> : null}
      {credit ? <span className="article-figure-credit">{credit}</span> : null}
    </span>
  );
}
