import { spawn } from 'node:child_process';

const MAX_CAPTURE_BYTES = 4 * 1024 * 1024;

/**
 * Run a child process with a wall-clock timeout, streaming line callbacks and
 * killing the whole process group if it overruns.
 */
export function runProcess(command, args = [], options = {}) {
  const {
    cwd = process.cwd(),
    env = process.env,
    timeoutMs = 120000,
    onLine = null,
    maxCaptureBytes = MAX_CAPTURE_BYTES,
  } = options;

  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
      });
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error?.message ?? error), timedOut: false });
      return;
    }

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let pending = '';

    const append = (target, chunk) => {
      if (target === 'stdout') {
        stdout += chunk;
        if (stdout.length > maxCaptureBytes) stdout = stdout.slice(-maxCaptureBytes);
      } else {
        stderr += chunk;
        if (stderr.length > maxCaptureBytes) stderr = stderr.slice(-maxCaptureBytes);
      }
    };

    const consume = (chunk) => {
      if (!onLine) return;
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) onLine(line);
      }
    };

    child.stdout.on('data', (data) => {
      const chunk = data.toString('utf8');
      append('stdout', chunk);
      consume(chunk);
    });
    child.stderr.on('data', (data) => {
      const chunk = data.toString('utf8');
      append('stderr', chunk);
      consume(chunk);
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, Math.max(1000, timeoutMs));

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (onLine && pending.trim()) onLine(pending);
      resolve({ code: code ?? -1, stdout, stderr, timedOut });
    };

    child.on('error', (error) => {
      append('stderr', String(error?.message ?? error));
      finish(-1);
    });
    child.on('close', (code) => finish(code));
  });
}
