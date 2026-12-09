import { spawn } from 'node:child_process';
import { openSync, closeSync, writeSync } from 'node:fs';

export type ProcessOutcome = {
  kind: 'exited' | 'failed' | 'timeout' | 'interrupted' | 'output-limit';
  code: number | null;
  detail: string;
};

/** POSIX process groups keep shutdown bounded even when a child leaves descendants behind. */
export async function runWorkProcess(options: {
  command: string[];
  cwd: string;
  prompt: string;
  stdout: string;
  stderr: string;
  timeoutMs: number;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  graceMs?: number;
  outputBytes?: number;
}): Promise<ProcessOutcome> {
  if (process.platform === 'win32') throw new Error('Unattended work currently requires macOS or Linux process groups.');
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) throw new Error('Positive process timeout required.');
  if (!options.command.length) throw new Error('Agent command required.');
  if (options.signal?.aborted) return { kind: 'interrupted', code: null, detail: 'Stopped before agent start.' };
  const stdout = openSync(options.stdout, 'wx', 0o600);
  let stderr: number;
  try { stderr = openSync(options.stderr, 'wx', 0o600); }
  catch (error) { closeSync(stdout); throw error; }
  try {
    return await new Promise<ProcessOutcome>((resolve) => {
      let outcome: ProcessOutcome | undefined;
      let bytes = 0;
      let finishing = false;
      let outputClosed = false;
      const child = spawn(options.command[0], options.command.slice(1), {
        cwd: options.cwd, env: options.env, detached: true, stdio: ['pipe', 'pipe', 'pipe'],
      });
      const groupSignal = (signal: NodeJS.Signals) => {
        if (child.pid) {
          try { process.kill(-child.pid, signal); }
          catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') child.kill(signal); }
        }
      };
      const finish = (result: ProcessOutcome) => {
        if (finishing) return;
        finishing = true;
        clearTimeout(deadline);
        options.signal?.removeEventListener('abort', abort);
        child.stdin.destroy();
        // Even a successful parent may have left children holding its output pipes open.
        groupSignal('SIGTERM');
        setTimeout(() => {
          groupSignal('SIGKILL');
          outputClosed = true;
          child.stdout.destroy();
          child.stderr.destroy();
          resolve(outcome ?? result);
        }, child.pid ? options.graceMs ?? 1000 : 0);
      };
      const stop = (kind: ProcessOutcome['kind'], detail: string) => {
        outcome ??= { kind, code: null, detail };
        finish(outcome);
      };
      const abort = () => stop('interrupted', 'Stopped by signal.');
      const deadline = setTimeout(() => stop('timeout', 'Agent exceeded its time limit.'), options.timeoutMs);
      options.signal?.addEventListener('abort', abort, { once: true });
      if (options.signal?.aborted) abort();
      const output = (fd: number, chunk: Buffer) => {
        if (outputClosed) return;
        const remaining = Math.max(0, (options.outputBytes ?? 16 * 1024 * 1024) - bytes);
        try { writeSync(fd, chunk.subarray(0, remaining)); }
        catch (error) { stop('failed', `Cannot save agent output: ${(error as Error).message}`); return; }
        bytes += chunk.length;
        if (chunk.length > remaining) stop('output-limit', 'Agent exceeded the combined output limit.');
      };
      child.stdout.on('data', chunk => output(stdout, chunk));
      child.stderr.on('data', chunk => output(stderr, chunk));
      child.stdin.on('error', () => { /* An agent may exit before reading the prompt. Exit status still applies. */ });
      child.on('error', error => stop('failed', `Cannot start agent: ${error.message}`));
      child.on('exit', (code, signal) => finish(outcome ?? {
        kind: code === 0 ? 'exited' : 'failed', code, detail: signal ? `Agent received ${signal}.` : `Agent exited ${code}.`,
      }));
      child.stdin.end(options.prompt);
    });
  } finally { closeSync(stdout); closeSync(stderr); }
}
