'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface CopySkillUrlProps {
  text: string;
  label: string;
  variant?: 'default' | 'outline';
}

async function writeToClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Embedded browsers may only allow copying a selection.
    }
  }

  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.position = 'fixed';
  textArea.style.opacity = '0';
  document.body.appendChild(textArea);
  try {
    textArea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textArea.remove();
  }
}

export function CopySkillUrl({ text, label, variant = 'default' }: CopySkillUrlProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    const copied = await writeToClipboard(text);
    setStatus(copied ? 'copied' : 'failed');
    if (copied) window.setTimeout(() => setStatus('idle'), 2000);
  };

  return (
    <Button type="button" onClick={copy} variant={variant} className="w-full sm:w-auto">
      {status === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{status === 'copied' ? 'Copied' : status === 'failed' ? 'Select and copy the text' : label}</span>
    </Button>
  );
}
