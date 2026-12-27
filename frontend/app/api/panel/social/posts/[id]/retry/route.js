import { handleSocial } from '../../../../../../../lib/social/context';
import { retrySocialPost } from '../../../../../../../lib/social/service.mjs';

export const maxDuration = 60;

export async function POST(request, { params }) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  return handleSocial(async context => {
    if (!/^\d+$/.test(id)) return { status: 404, json: { error: 'No encontramos esa publicación.' } };
    return retrySocialPost(id, body, context);
  }, { publish: true });
}
