'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Loading } from '../../../../components/ui/Loading';
import { DraftEditor } from '../[id]/DraftEditor';

/** Any template — including your own and ones published by Wakeel Pro — opened by id: /app/drafting/use/?id=… */
function Inner() {
  const id = useSearchParams().get('id') ?? '';
  return <DraftEditor key={id} id={id} />;
}

export default function UseTemplatePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Inner />
    </Suspense>
  );
}
