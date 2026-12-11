import { describe, expect, it } from 'vitest';
import { viewableType } from '../../src/lib/files';

describe('which uploaded files may open in a tab', () => {
  it('PDFs, pictures and plain text open, shown as that type', () => {
    expect(viewableType('application/pdf')).toBe('application/pdf');
    expect(viewableType('IMAGE/JPEG; charset=x')).toBe('image/jpeg');
    expect(viewableType('', 'image/png')).toBe('image/png');
  });
  it('HTML, SVG, scripts and unknown files never open in a tab', () => {
    expect(viewableType('text/html')).toBeNull();
    expect(viewableType('image/svg+xml')).toBeNull();
    expect(viewableType('application/xhtml+xml')).toBeNull();
    expect(viewableType('application/octet-stream')).toBeNull();
    expect(viewableType(undefined, null, '')).toBeNull();
  });
  it('a viewable claim wins, because the file is then shown only as that type', () => {
    expect(viewableType('text/html', 'application/pdf')).toBe('application/pdf');
  });
});
