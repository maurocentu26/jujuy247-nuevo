import { handleSocial } from '../../../../../lib/social/context';
import { createSocialPost } from '../../../../../lib/social/service.mjs';
import { defaultTexts } from '../../../../../lib/social/captions.mjs';
import { articleUrl } from '../../../../../lib/site';

// Instagram procesa la imagen antes de publicar: puede tardar varios segundos.
export const maxDuration = 60;

// Historial, redes disponibles y textos sugeridos de una noticia.
export async function GET(request) {
  const articleId = new URL(request.url).searchParams.get('article');
  return handleSocial(async ({ config, allowed, deps }) => {
    const article = await deps.loadArticle(articleId);
    if (!article) return { status: 404, json: { error: 'No encontramos la noticia.' } };
    const url = articleUrl(article.slug);
    return {
      status: 200,
      json: {
        dryRun: config.dryRun,
        allowed,
        networks: config.networks.map(network => ({ ...network, ...defaultTexts(network.id, article, url) })),
        posts: await deps.store.list(article.id),
      },
    };
  });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  return handleSocial(context => createSocialPost(body, context), { publish: true });
}
