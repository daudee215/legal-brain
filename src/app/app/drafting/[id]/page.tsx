import { templates } from '../../../../data/library';
import { DraftEditor } from './DraftEditor';

export function generateStaticParams() {
  return templates.map((t) => ({ id: t.id }));
}

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DraftEditor id={id} />;
}
