// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as signalR from '@microsoft/signalr';
import { SignalRService } from '../src/services/signalrService';

describe('SignalRService', () => {
  let handlers: Record<string, (arg?: any) => void>;
  let reconnectedCb: (() => void) | undefined;
  let mockConnection: any;
  let capturedRetryPolicy: signalR.IRetryPolicy | undefined;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers();
    handlers = {};
    reconnectedCb = undefined;
    capturedRetryPolicy = undefined;

    mockConnection = {
      state: signalR.HubConnectionState.Connected,
      on: vi.fn((event: string, cb: (arg?: any) => void) => {
        handlers[event] = cb;
      }),
      onreconnected: vi.fn((cb: () => void) => {
        reconnectedCb = cb;
      }),
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      invoke: vi.fn().mockResolvedValue(undefined),
    };

    vi.spyOn(signalR.HubConnectionBuilder.prototype, 'withUrl').mockReturnThis();
    vi.spyOn(signalR.HubConnectionBuilder.prototype, 'withAutomaticReconnect').mockImplementation(function (
      this: signalR.HubConnectionBuilder,
      policy: any
    ) {
      capturedRetryPolicy = policy;
      return this;
    });
    vi.spyOn(signalR.HubConnectionBuilder.prototype, 'build').mockReturnValue(mockConnection);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('connects, routes hub events, joins/leaves conversations, reconnects, and stops', async () => {
    const svc = new SignalRService();
    const onStreamChunk = vi.fn();
    const onConversationEvent = vi.fn();
    const onPermissionRequested = vi.fn();
    const onDiffCreated = vi.fn();
    const onNotification = vi.fn();
    const onReconnected = vi.fn();

    svc.onStreamChunk = onStreamChunk;
    svc.onConversationEvent = onConversationEvent;
    svc.onPermissionRequested = onPermissionRequested;
    svc.onDiffCreated = onDiffCreated;
    svc.onNotification = onNotification;
    svc.onReconnected = onReconnected;

    svc.joinConversation('conv-pre');
    svc.start();
    // Second start is a no-op
    svc.start();

    await Promise.resolve();
    await Promise.resolve();

    expect(mockConnection.invoke).toHaveBeenCalledWith('JoinConversation', 'conv-pre');
    expect(capturedRetryPolicy?.nextRetryDelayInMilliseconds({ previousRetryCount: 0 } as any)).toBe(1000);
    expect(capturedRetryPolicy?.nextRetryDelayInMilliseconds({ previousRetryCount: 10 } as any)).toBe(5000);

    // Trigger hub events (both camelCase and PascalCase payloads)
    handlers['streamChunk']({ ConversationId: 'c1', Chunk: 'hi' });
    expect(onStreamChunk).toHaveBeenCalledWith({ conversationId: 'c1', chunk: 'hi' });

    handlers['conversationEvent']({ conversationId: 'c1', eventName: 'conversation.started' });
    expect(onConversationEvent).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'c1', eventName: 'conversation.started' })
    );

    handlers['permissionRequested']({ id: 'perm-1' });
    expect(onPermissionRequested).toHaveBeenCalledWith({ id: 'perm-1' });

    handlers['diffCreated']({ relativePath: 'a.ts' });
    expect(onDiffCreated).toHaveBeenCalledWith({ relativePath: 'a.ts' });

    handlers['notification']({ title: 'Alert', message: 'Oops', level: 'error' });
    expect(onNotification).toHaveBeenCalledWith({ title: 'Alert', message: 'Oops', level: 'error' });

    handlers['notification']({});
    expect(onNotification).toHaveBeenCalledWith({ title: 'Notification', message: '', level: 'info' });

    // Switch conversation -> leaves previous, joins new
    svc.joinConversation('conv-2');
    expect(mockConnection.invoke).toHaveBeenCalledWith('LeaveConversation', 'conv-pre');
    expect(mockConnection.invoke).toHaveBeenCalledWith('JoinConversation', 'conv-2');

    // Reconnected re-joins active conversation
    reconnectedCb?.();
    expect(mockConnection.invoke).toHaveBeenCalledWith('JoinConversation', 'conv-2');
    expect(onReconnected).toHaveBeenCalledTimes(1);

    svc.leaveConversation('conv-2');
    svc.stop();
    expect(mockConnection.stop).toHaveBeenCalledTimes(1);
  });

  it('retries connection after failure and clears timer on stop', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockConnection.start.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(undefined);

    const svc = new SignalRService();
    svc.start();
    await Promise.resolve();
    await Promise.resolve();

    expect(mockConnection.start).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(mockConnection.start).toHaveBeenCalledTimes(2);

    svc.stop();
  });
});
