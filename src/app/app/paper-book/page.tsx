'use client';

import { Redirect } from '../../../components/shell/Redirect';

/** Paper Book now lives inside Documents, as its own tab. */
export default function PaperBookMoved() {
  return <Redirect to="/app/documents/?tab=paperbook" />;
}
