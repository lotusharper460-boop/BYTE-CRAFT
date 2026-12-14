import { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import Redis, { RedisOptions } from 'ioredis';

export interface UserTokenPayload {
  sub: string;
  sid?: string;
  roles?: string[];
  /** Present only on the scoped tokens issued to anonymous public-exam candidates. */
  kind?: 'PUBLIC_ATTEMPT';
  attemptId?: string;
}

export interface RealtimeMessage {
  event: string;
  target?: {
    userIds?: string[];
    roles?: string[];
    rooms?: string[];
  };
  data: Record<string, unknown>;
}

export function setupRealtimeServer(
  httpServer: HttpServer,
  options: {
    redisUrl: string;
    jwtSecret: string;
    webOrigin: string;
  },
) {
  const allowedOrigins = options.webOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new Server(httpServer, {
    cors: {
      // Exact-match allowlist: the web app's origin only. Non-browser clients
      // (no Origin header) are not subject to CORS and pass through.
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        callback(null, allowedOrigins.includes(origin));
      },
      credentials: true,
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
    pingTimeout: 30000,
    pingInterval: 15000,
  });

  // Authentication middleware — fail closed.
  //
  // Two token kinds are accepted, both HS256-signed with the API's secret:
  //   * a session access token (sub + roles)  → staff / student users
  //   * a scoped PUBLIC_ATTEMPT token         → anonymous public-exam candidates
  // Anything else (missing, expired, forged, wrong algorithm) is rejected;
  // there is no unauthenticated "guest" downgrade any more.
  io.use((socket: Socket, next) => {
    const rawToken =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!rawToken) {
      return next(new Error('UNAUTHORIZED'));
    }

    try {
      const decoded = jwt.verify(rawToken, options.jwtSecret, {
        algorithms: ['HS256'],
      }) as UserTokenPayload;

      if (decoded.kind === 'PUBLIC_ATTEMPT') {
        if (!decoded.attemptId || !decoded.sub) {
          return next(new Error('UNAUTHORIZED'));
        }
        socket.data.isGuest = true;
        socket.data.attemptId = decoded.attemptId;
        return next();
      }

      if (!decoded.sub) {
        return next(new Error('UNAUTHORIZED'));
      }
      socket.data.user = {
        id: decoded.sub,
        roles: Array.isArray(decoded.roles) ? decoded.roles : [],
      };
      socket.data.isGuest = false;
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;

    if (user?.id) {
      // Join user's personal notification and event room
      socket.join(`user:${user.id}`);

      // Join role rooms
      for (const role of user.roles || []) {
        socket.join(`role:${role}`);
      }
      console.log(`[Socket] User connected: ${user.id} (${(user.roles || []).join(', ')}) [Socket: ${socket.id}]`);
    } else {
      console.log(`[Socket] Guest candidate connected: [Socket: ${socket.id}]`);
    }

    // Allow clients to join specific channels (both exam candidates and invigilators)
    socket.on('join_sitting', (sittingId: string) => {
      if (typeof sittingId === 'string' && sittingId.trim()) {
        const cleanSittingId = sittingId.trim();
        const room = `sitting:${cleanSittingId}`;
        socket.join(room);

        // Administrators also join the staff channel (proctor events are
        // relayed there; candidates never receive them).
        const isStaff = user?.roles?.some((r: string) => String(r).toUpperCase() === 'ADMIN');
        if (isStaff) {
          socket.join(`sitting:${cleanSittingId}:staff`);
        }

        console.log(`[Socket] ${socket.id} (${user?.id || 'guest'}, ${(user?.roles || []).join(',')}) joined room ${room}`);
      }
    });

    socket.on('leave_sitting', (sittingId: string) => {
      if (typeof sittingId === 'string' && sittingId.trim()) {
        const cleanSittingId = sittingId.trim();
        const room = `sitting:${cleanSittingId}`;
        socket.leave(room);
        socket.leave(`sitting:${cleanSittingId}:staff`);
        console.log(`[Socket] ${socket.id} left room ${room}`);
      }
    });

    // Proctor heartbeat relay - directed strictly to invigilators/staff
    socket.on('proctor_event', (payload: { sittingId: string; type: string; data?: any }) => {
      if (payload?.sittingId) {
        socket.to(`sitting:${payload.sittingId}:staff`).emit('proctor_event', {
          ...payload,
          senderId: user?.id,
          timestamp: new Date().toISOString(),
        });
      }
    });

    socket.on('disconnect', (reason) => {
      console.log(`[Socket] Client disconnected: ${socket.id} (reason: ${reason})`);
    });
  });

  // Redis Subscriber for cross-process events
  let redisUrl = (options.redisUrl || 'redis://localhost:6379').trim();
  const isUpstash = redisUrl.includes('upstash.io');
  if (isUpstash && redisUrl.startsWith('redis://')) {
    redisUrl = redisUrl.replace(/^redis:\/\//, 'rediss://');
  }

  const redisOptions: RedisOptions = {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
    connectTimeout: 10000,
    retryStrategy: (times: number) => Math.min(times * 100, 3000),
  };

  if (redisUrl.startsWith('rediss://') || isUpstash) {
    redisOptions.tls = { rejectUnauthorized: false };
  }

  const redisSub = new Redis(redisUrl, redisOptions);

  redisSub.on('error', (err) => {
    console.warn(`[Realtime Redis] Connection warning: ${err.message}`);
  });

  redisSub.subscribe('cbt:events', (err, count) => {
    if (err) {
      console.error('[Realtime Redis] Subscription failed:', err.message);
    } else {
      console.log(`[Realtime Redis] Subscribed to cbt:events (${count} channel)`);
    }
  });

  redisSub.on('message', (_channel, rawMessage) => {
    try {
      const msg: any = JSON.parse(rawMessage);
      const event = msg.event;
      const target = msg.target;
      const data = msg.data || msg.payload || {};

      if (!event) return;

      const eventEnvelope = { type: event, ...data };

      if (target?.userIds?.length) {
        for (const uid of target.userIds) {
          io.to(`user:${uid}`).emit(event, data);
          io.to(`user:${uid}`).emit('event', eventEnvelope);
        }
      }

      if (target?.roles?.length) {
        for (const role of target.roles) {
          io.to(`role:${role}`).emit(event, data);
          io.to(`role:${role}`).emit('event', eventEnvelope);
        }
      }

      if (target?.rooms?.length) {
        for (const room of target.rooms) {
          io.to(room).emit(event, data);
          io.to(room).emit('event', eventEnvelope);
        }
      }

      // If no targets were specified, broadcast globally
      if (!target?.userIds?.length && !target?.roles?.length && !target?.rooms?.length) {
        io.emit(event, data);
        io.emit('event', eventEnvelope);
      }
    } catch (err: any) {
      console.warn('[Realtime Redis] Failed to parse event payload:', err.message);
    }
  });

  return io;
}
