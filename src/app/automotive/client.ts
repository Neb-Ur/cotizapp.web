import { Injectable, signal } from '@angular/core';
import { getFirebaseAuthInstance } from '../core/config/firebase.config';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyBeforeUpdateEmail,
  signOut,
  reload,
  updatePassword,
  type User,
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
} from 'firebase/auth';
import { API_BASE_URL } from '../core/config/api.config';

export class ClientError extends Error {
  constructor(
    message: string,
    public code = '',
    public status = 0,
  ) {
    super(message);
  }
}
export const errorText = (e: any) =>
  e instanceof ClientError
    ? e.message
    : (
        {
          'auth/invalid-credential': 'Correo o contraseña incorrectos.',
          'auth/email-already-in-use':
            'Ese correo ya tiene una cuenta. Ingresa o recupera tu contraseña.',
          'auth/weak-password':
            'Usa una contraseña de al menos diez caracteres.',
          'auth/too-many-requests':
            'Espera unos minutos antes de volver a intentar.',
          'auth/requires-recent-login':
            'Vuelve a ingresar antes de cambiar tu contraseña.',
          'auth/invalid-email': 'Revisa el formato del correo.',
        } as any
      )[e?.code] ||
      'No pudimos completar la operación. Conserva tus cambios y vuelve a intentar.';
export const uid = () => crypto.randomUUID();
export const slug = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export function safeNext(path: string | null) {
  if (
    !path?.startsWith('/') ||
    path.startsWith('//') ||
    /[\\\u0000-\u0020]/.test(path)
  )
    return '/mis-solicitudes';
  try {
    const url = new URL(path, 'https://trovio.local');
    return url.origin === 'https://trovio.local'
      ? url.pathname + url.search + url.hash
      : '/mis-solicitudes';
  } catch {
    return '/mis-solicitudes';
  }
}
@Injectable({ providedIn: 'root' })
export class AutoClient {
  readonly user = signal<User | null>(null);
  readonly profile = signal<any>(null);
  readonly initializing = signal(true);
  readonly config = signal<any>(null);
  readonly expired = signal(false);
  readonly authError = signal('');
  private profileVersion = 0;
  private authIntentAt = 0;
  private initial: Promise<void>;
  private finish!: () => void;
  private lastActivity = Date.now();
  constructor() {
    this.initial = new Promise((resolve) => (this.finish = resolve));
    if (typeof window === 'undefined') {
      this.initializing.set(false);
      this.finish();
      return;
    }
    void this.start();
    for (const event of ['pointerdown', 'keydown', 'scroll', 'touchstart'])
      window.addEventListener(
        event,
        () => {
          this.lastActivity = Date.now();
          if (this.user())
            try {
              localStorage.setItem(
                'trovio.auto.activity.' + this.user()!.uid,
                String(this.lastActivity),
              );
            } catch {}
        },
        { passive: true },
      );
    window.addEventListener('storage', (e) => {
      if (this.user() && e.key === 'trovio.auto.activity.' + this.user()!.uid)
        this.lastActivity = Number(e.newValue) || Date.now();
    });
    setInterval(() => {
      if (this.user() && Date.now() - this.lastActivity > 30 * 60000) {
        this.expired.set(true);
        void this.logout();
      }
    }, 30000);
  }
  private async start() {
    try {
      const auth = await getFirebaseAuthInstance();
      onAuthStateChanged(auth, async (user) => {
        this.user.set(user);
        this.profile.set(null);
        try {
          if (user) {
            let previous = 0;
            try {
              previous = Number(
                localStorage.getItem('trovio.auto.activity.' + user.uid),
              );
            } catch {}
            if (
              previous &&
              Date.now() - this.authIntentAt > 10000 &&
              Date.now() - previous > 30 * 60000
            ) {
              this.expired.set(true);
              await this.logout();
              return;
            }
            this.lastActivity = previous || Date.now();
            await this.refreshProfile();
          }
        } catch (e) {
          this.authError.set(errorText(e));
        } finally {
          this.initializing.set(false);
          this.finish();
        }
      });
    } catch {
      this.initializing.set(false);
      this.finish();
    }
  }
  ready() {
    return this.initial;
  }
  async request<T = any>(
    path: string,
    method = 'GET',
    body?: any,
    secure = false,
  ): Promise<T> {
    if (secure && !this.user()) await this.ready();
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (secure) {
      const user = this.user();
      if (!user)
        throw new ClientError(
          'Inicia sesión para continuar.',
          'AUTH_REQUIRED',
          401,
        );
      try {
        headers['Authorization'] = `Bearer ${await user.getIdToken()}`;
      } catch (e: any) {
        if (
          [
            'auth/user-token-expired',
            'auth/user-disabled',
            'auth/id-token-revoked',
          ].includes(e?.code)
        )
          await this.logout();
        throw e;
      }
    }
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/auto${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      });
    } catch {
      throw new ClientError(
        'No hay conexión. Conserva tus cambios y vuelve a intentar.',
        'NETWORK',
      );
    }
    let result: any;
    try {
      result = await response.json();
    } catch {
      throw new ClientError(
        'El servicio no respondió correctamente. Intenta nuevamente.',
        'SERVICE',
        response.status,
      );
    }
    if (secure && response.status === 401) await this.logout();
    if (secure && response.status === 423 && this.profile())
      this.profile.set({ ...this.profile(), status: 'restringida' });
    if (!response.ok || !result.ok)
      throw new ClientError(
        result.error?.message || 'No se pudo completar la operación.',
        result.error?.code,
        response.status,
      );
    return result.data;
  }
  async loadConfig(refresh = false) {
    if (refresh || !this.config())
      this.config.set(await this.request('/config'));
    return this.config();
  }
  async refreshProfile() {
    const version = ++this.profileVersion,
      owner = this.user()?.uid;
    try {
      const result = await this.request('/account', 'GET', undefined, true);
      if (version === this.profileVersion && owner === this.user()?.uid)
        this.profile.set(result);
      this.authError.set('');
      return result;
    } catch (e) {
      this.authError.set(errorText(e));
      throw e;
    }
  }
  async login(email: string, password: string, remember: boolean) {
    const auth = await getFirebaseAuthInstance();
    await setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence,
    );
    this.authIntentAt = Date.now();
    const credential = await signInWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    );
    this.user.set(credential.user);
    await this.refreshProfile();
    this.lastActivity = Date.now();
    try {
      localStorage.setItem(
        'trovio.auto.activity.' + credential.user.uid,
        String(this.lastActivity),
      );
    } catch {}
    this.expired.set(false);
  }
  async register(
    email: string,
    password: string,
    name: string,
    next: string,
    sendMail = true,
  ) {
    if (password.length < 10)
      throw new ClientError('Usa una contraseña de al menos diez caracteres.');
    const auth = await getFirebaseAuthInstance();
    await setPersistence(auth, browserLocalPersistence);
    const credential = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    );
    this.user.set(credential.user);
    await this.acceptTerms(name);
    try {
      if (sendMail) await this.sendVerification(next);
    } catch {
      /* The account exists. The verification page offers retry. */
    }
  }
  async acceptTerms(name: string) {
    const result = await this.request(
      '/account/register',
      'POST',
      { name, accepted: true },
      true,
    );
    this.profileVersion++;
    this.profile.set(result);
    this.authError.set('');
  }
  async sendVerification(next = '/mis-solicitudes') {
    const user = this.user();
    if (user)
      await sendEmailVerification(user, {
        url: `${location.origin}/verificar-correo?next=${encodeURIComponent(safeNext(next))}`,
      });
  }
  async correctEmail(value: string, next: string) {
    const user = this.user();
    if (user)
      await verifyBeforeUpdateEmail(user, value.trim(), {
        url: `${location.origin}/verificar-correo?next=${encodeURIComponent(safeNext(next))}`,
      });
  }
  async checkVerification() {
    const user = this.user();
    if (user) {
      await reload(user);
      await user.getIdToken(true);
      await this.refreshProfile();
    }
    return this.profile()?.verified;
  }
  async recover(email: string) {
    try {
      await sendPasswordResetEmail(
        await getFirebaseAuthInstance(),
        email.trim(),
      );
    } catch (e: any) {
      if (e.code !== 'auth/user-not-found') throw e;
    }
  }
  async password(value: string) {
    if (value.length < 10)
      throw new ClientError('Usa una contraseña de al menos diez caracteres.');
    if (this.user()) await updatePassword(this.user()!, value);
  }
  async logout() {
    if (typeof sessionStorage !== 'undefined')
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('trovio.private.'))
        .forEach((k) => sessionStorage.removeItem(k));
    this.profile.set(null);
    this.user.set(null);
    this.profileVersion++;
    try {
      for (const key of ['cotizapp-session', 'cotizapp-session-activity'])
        localStorage.removeItem(key);
    } catch {}
    await signOut(await getFirebaseAuthInstance());
  }
  async upload(type: string, target: string, file: File, mediaId = uid()) {
    await this.ready();
    const user = this.user();
    if (!user) throw new ClientError('Inicia sesión para adjuntar fotos.');
    if (
      !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(
        file.type,
      )
    )
      throw new ClientError(
        'Usa una foto JPG, PNG, WebP o AVIF. Convierte HEIC a JPG desde tu teléfono.',
      );
    if (file.size > 8 * 1024 * 1024)
      throw new ClientError('La fotografía debe pesar como máximo 8 MB.');
    const response = await fetch(
      `${API_BASE_URL}/auto/media/${type}/${target}/${mediaId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`,
          'Content-Type': file.type,
        },
        body: file,
      },
    );
    const result = await response.json();
    if (!response.ok)
      throw new ClientError(
        result.error?.message || 'No se pudo subir la foto.',
      );
    return result.data;
  }
  async privatePhoto(id: string) {
    const user = this.user();
    if (!user) return '';
    const response = await fetch(`${API_BASE_URL}/auto/media/${id}`, {
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      cache: 'no-store',
    });
    if (!response.ok) return '';
    return URL.createObjectURL(await response.blob());
  }
  event(name: string, resource = '') {
    if (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('trovio.analytics') === 'yes'
    )
      void this.request('/events', 'POST', { name, resource }).catch(() => {});
  }
}
@Injectable({ providedIn: 'root' })
export class QuoteDraft {
  readonly value = signal<any>(this.restore());
  readonly warning = signal('');
  private empty() {
    return {
      id: uid(),
      vehicle: {
        make: '',
        model: '',
        year: null,
        engine: '',
        version: '',
        transmission: '',
      },
      lines: [],
      storeIds: [],
      updatedAt: Date.now(),
    };
  }
  private restore() {
    if (typeof localStorage === 'undefined') return this.empty();
    try {
      const value = JSON.parse(
        localStorage.getItem('trovio.auto.quote.v1') || 'null',
      );
      if (
        value &&
        Array.isArray(value.lines) &&
        value.lines.length <= 10 &&
        Date.now() - value.updatedAt < 7 * 86400000
      )
        return value;
    } catch {}
    return this.empty();
  }
  persist() {
    const value = this.value();
    value.updatedAt = Date.now();
    this.value.set({ ...value });
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem('trovio.auto.quote.v1', JSON.stringify(value));
    } catch {
      this.warning.set(
        'La lista se conserva durante esta sesión. Tu navegador no permite guardarla al cerrar.',
      );
    }
  }
  add(part?: any) {
    const v = this.value();
    if (v.lines.length >= 10)
      throw new ClientError('La lista admite hasta diez piezas.');
    const existing =
      part && v.lines.find((l: any) => l.preferredPartId === part.id);
    if (existing) {
      existing.quantity++;
    } else
      v.lines.push({
        id: uid(),
        name: part?.name || '',
        quantity: 1,
        position: part?.details?.position || '',
        partNumber: part?.partNumber || '',
        notes: '',
        preferredPartId: part?.id || null,
        photoIds: [],
      });
    if (!v.vehicle.make && part) {
      const car = part.vehicle || part.donor;
      if (car) v.vehicle = { ...v.vehicle, ...car };
    }
    if (
      part?.store?.id &&
      !v.storeIds.includes(part.store.id) &&
      v.storeIds.length < 5
    )
      v.storeIds.push(part.store.id);
    this.persist();
  }
  remove(index: number) {
    this.value().lines.splice(index, 1);
    this.persist();
  }
  reset() {
    this.value.set(this.empty());
    this.persist();
  }
  copy(q: any) {
    this.value.set({
      id: uid(),
      vehicle: q.vehicle,
      lines: q.lines.map((l: any) => ({ ...l.data, id: uid(), photoIds: [] })),
      storeIds: q.recipients.map((r: any) => r.store_id),
      updatedAt: Date.now(),
    });
    this.persist();
  }
}
