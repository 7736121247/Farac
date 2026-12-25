import { useEffect, useRef, useState } from 'react';
import type { ActiveCollaborator, StudioMember, StudioStateResponse } from '../types/studio';

function getTabSessionId(): string {
  const existing = sessionStorage.getItem('fc_studio_session_id');
  if (existing) return existing;
  const created =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  sessionStorage.setItem('fc_studio_session_id', created);
  return created;
}

export interface StudioSyncNotice {
  actorName: string;
  summary: string;
  at: number;
}

export function useStudioSync(
  activeMember: StudioMember,
  activeTab: string,
  onRemoteState: (state: StudioStateResponse, notice: StudioSyncNotice | null) => void
) {
  const [wsConnected, setWsConnected] = useState(false);
  const [activeUsers, setActiveUsers] = useState<ActiveCollaborator[]>([]);
  const sessionIdRef = useRef<string>(getTabSessionId());
  const wsRef = useRef<WebSocket | null>(null);
  const memberRef = useRef(activeMember);
  const tabRef = useRef(activeTab);
  const onRemoteStateRef = useRef(onRemoteState);

  memberRef.current = activeMember;
  tabRef.current = activeTab;
  onRemoteStateRef.current = onRemoteState;

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws/studio`);
      wsRef.current = socket;

      socket.onopen = () => {
        attempt = 0;
        setWsConnected(true);
        socket.send(
          JSON.stringify({
            type: 'presence:hello',
            sessionId: sessionIdRef.current,
            memberId: memberRef.current.id,
            memberName: memberRef.current.name,
            memberRole: memberRef.current.role,
            activeTab: tabRef.current,
          })
        );
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: StudioStateResponse;
            users?: ActiveCollaborator[];
            actorName?: string;
            summary?: string;
          };
          if (msg.type === 'presence:update' && Array.isArray(msg.users)) {
            setActiveUsers(msg.users);
          } else if (msg.type === 'studio:init') {
            if (Array.isArray(msg.users)) setActiveUsers(msg.users);
            if (msg.state) onRemoteStateRef.current(msg.state, null);
          } else if (msg.type === 'studio:state' && msg.state) {
            const notice =
              msg.summary && msg.actorName
                ? { actorName: msg.actorName, summary: msg.summary, at: Date.now() }
                : null;
            onRemoteStateRef.current(msg.state, notice);
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!closed) {
          const delay = Math.min(8000, 1000 * Math.pow(2, attempt));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };
    };

    connect();

    const triggerSync = () => {
      if (closed) return;
      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'studio:sync' }));
      } else {
        void fetch('/api/studio')
          .then((res) => (res.ok ? res.json() : null))
          .then((data: StudioStateResponse | null) => {
            if (data && !closed) {
              onRemoteStateRef.current(data, null);
            }
          })
          .catch(() => {
            // Ignore transient network errors
          });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync();
      }
    };

    window.addEventListener('focus', triggerSync);
    document.addEventListener('visibilitychange', handleVisibility);
    const heartbeat = window.setInterval(() => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        triggerSync();
      }
    }, 15000);

    return () => {
      closed = true;
      window.removeEventListener('focus', triggerSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(heartbeat);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: 'presence:update',
          sessionId: sessionIdRef.current,
          memberId: activeMember.id,
          memberName: activeMember.name,
          memberRole: activeMember.role,
          activeTab,
        })
      );
    }
  }, [activeMember.id, activeMember.name, activeMember.role, activeTab]);

  return {
    sessionId: sessionIdRef.current,
    wsConnected,
    activeUsers,
  };
}
