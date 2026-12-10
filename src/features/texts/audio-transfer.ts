export class TransferFailed extends Error {}
export class TransferAborted extends Error {}

export type PutOptions = {
  url: string;
  headers: Record<string, string>;
  file: Blob;
  signal: AbortSignal;
  onProgress: (percent: number) => void;
};

// O envio direto ao storage usa XMLHttpRequest porque o fetch não informa quanto já saiu. Os cabeçalhos são exatamente
// os que o servidor assinou; o Content-Length o navegador põe sozinho.
export function putFile({ url, headers, file, signal, onProgress }: PutOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new TransferAborted());
      return;
    }
    const request = new XMLHttpRequest();
    const onAbort = () => request.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    const done = (settle: () => void) => {
      signal.removeEventListener('abort', onAbort);
      settle();
    };
    request.upload.onprogress = (event) => {
      // O 100% é só quando o storage responde: antes disso o arquivo ainda não foi aceito.
      if (event.lengthComputable && event.total > 0)
        onProgress(Math.min(99, Math.floor((event.loaded / event.total) * 100)));
    };
    request.onload = () =>
      done(() => (request.status >= 200 && request.status < 300 ? resolve() : reject(new TransferFailed())));
    request.onerror = () => done(() => reject(new TransferFailed()));
    request.ontimeout = () => done(() => reject(new TransferFailed()));
    request.onabort = () => done(() => reject(new TransferAborted()));
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.send(file);
  });
}
