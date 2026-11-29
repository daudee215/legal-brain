'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { TemplateBuilder } from '../../../../components/drafting/TemplateBuilder';
import { Loading } from '../../../../components/ui/Loading';
import { snapshot } from '../../../../lib/repo';
import { useData } from '../../../../lib/useData';

/** Upload a draft and turn it into a template: /app/drafting/new/ — or change one of your own: ?edit=<id>. */
function Inner() {
  const editId = useSearchParams().get('edit') ?? undefined;
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <TemplateBuilder key={editId ?? 'new'} editId={editId} userTemplates={db.userTemplates} builtinIds={db.templates.map((x) => x.id)} />;
}

export default function NewTemplatePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Inner />
    </Suspense>
  );
}
