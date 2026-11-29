import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';
import { BikiniBottomBackdrop } from './components/BikiniBottomBackdrop';
import { FramesView } from './components/FramesView';
import { GalleryView } from './components/GalleryView';
import { LoginPage } from './components/LoginPage';
import { PhotoLogView } from './components/PhotoLogView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StripModal } from './components/StripModal';
import { StudioView } from './components/StudioView';
import { TopBar } from './components/TopBar';
import { WebcamBoothModal } from './components/WebcamBoothModal';
import { ApiError, api, formatBytes } from './lib/api';
import {
  generateStripCode,
  makeThumbnailBlob,
  parseSvgFrame,
} from './lib/photostrip';
import type {
  AppTab,
  AuthStatus,
  AuthUser,
  BootstrapResponse,
  CacheStats,
  FilterPreset,
  FrameItem,
  LogItem,
  ParsedFrame,
  PhotoItem,
  PrintSettings,
  ShareConfig,
  StripItem,
  StudioFramePrefs,
  StudioSlot,
} from './types';

const PREFS_KEY = 'midsnap_studio_frame_prefs_v1';
const PRINT_KEY = 'midsnap_print_settings_v1';

const DEFAULT_FRAME_PREFS: StudioFramePrefs = {
  mode: 'last_used',
  pinnedFrameId: null,
  lastUsedFrameId: null,
};

const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  imageForm: 'png',
  defaultCopies: 1,
  paperType: 'glossy',
  quality: 'high',
  borderless: true,
  remindBeforePrinting: true,
};

function loadFramePrefs(): StudioFramePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_FRAME_PREFS;
    const parsed = JSON.parse(raw) as Partial<StudioFramePrefs>;
    return {
      mode:
        parsed.mode === 'pinned' || parsed.mode === 'clear' || parsed.mode === 'last_used'
          ? parsed.mode
          : 'last_used',
      pinnedFrameId: typeof parsed.pinnedFrameId === 'number' ? parsed.pinnedFrameId : null,
      lastUsedFrameId: typeof parsed.lastUsedFrameId === 'number' ? parsed.lastUsedFrameId : null,
    };
  } catch {
    return DEFAULT_FRAME_PREFS;
  }
}

function saveFramePrefs(prefs: StudioFramePrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

function loadPrintSettings(): PrintSettings {
  try {
    const raw = localStorage.getItem(PRINT_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    const p = JSON.parse(raw) as Partial<PrintSettings>;
    return {
      imageForm: p.imageForm === 'jpg' ? 'jpg' : 'png',
      defaultCopies:
        typeof p.defaultCopies === 'number'
          ? Math.max(1, Math.min(99, p.defaultCopies))
          : 1,
      paperType:
        p.paperType === 'matte' || p.paperType === 'luster' ? p.paperType : 'glossy',
      quality: p.quality === 'standard' ? 'standard' : 'high',
      borderless: typeof p.borderless === 'boolean' ? p.borderless : true,
      remindBeforePrinting:
        typeof p.remindBeforePrinting === 'boolean' ? p.remindBeforePrinting : true,
    };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

const EMPTY_CACHE: CacheStats = {
  frames: {
    total: 0,
    referenced: 0,
    unreferenced: 0,
    totalBytes: 0,
    unreferencedBytes: 0,
  },
  photos: {
    total: 0,
    referenced: 0,
    unreferenced: 0,
    totalBytes: 0,
    unreferencedBytes: 0,
  },
  strips: { total: 0 },
  slots: { total: 0 },
  shareLinks: { active: 0, expired: 0 },
  photoLog: { total: 0 },
};

function makeEmptySlot(): StudioSlot {
  return { photoId: null, blob: null, url: null, img: null, z: 1, ox: 0, oy: 0 };
}

function revokeSlot(st: StudioSlot) {
  if (st.url && st.url.startsWith('blob:')) URL.revokeObjectURL(st.url);
  st.img?.close();
}

export function App() {
  // Session authentication state
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  // Navigation & shell state
  const [tab, setTab] = useState<AppTab>('studio');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  // App data
  const [frames, setFrames] = useState<FrameItem[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [strips, setStrips] = useState<StripItem[]>([]);
  const [log, setLog] = useState<LogItem[]>([]);
  const [cache, setCache] = useState<CacheStats>(EMPTY_CACHE);
  const [shareConfig, setShareConfig] = useState<ShareConfig>({
    ready: false,
    hours: 24,
    max: 9.5 * 1024 * 1024,
  });

  // Studio & Settings Preferences
  const [framePrefs, setFramePrefs] = useState<StudioFramePrefs>(loadFramePrefs);
  const [printSettings] = useState<PrintSettings>(loadPrintSettings);
  const [activeFrame, setActiveFrame] = useState<ParsedFrame | null>(null);
  const [slots, setSlots] = useState<StudioSlot[]>([]);
  const [filterPreset, setFilterPreset] = useState<FilterPreset>('none');
  const [caption, setCaption] = useState('');
  const [stripTitle, setStripTitle] = useState('');
  const [stripCode, setStripCode] = useState(() => generateStripCode());
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Modals
  const [activeStripModal, setActiveStripModal] = useState<StripItem | null>(null);
  const [webcamState, setWebcamState] = useState<{ open: boolean; slotIdx: number | null }>({
    open: false,
    slotIdx: null,
  });
  const [confirmDlg, setConfirmDlg] = useState<{
    title: string;
    message: string;
    resolve: (ok: boolean) => void;
  } | null>(null);

  // Toast
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'bad' | 'work' } | null>(null);

  const showToast = useCallback((msg: string, tone: 'ok' | 'bad' | 'work' = 'ok') => {
    if (!msg) {
      setToast(null);
      return;
    }
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast || toast.tone === 'work') return;
    const id = setTimeout(() => setToast(null), toast.tone === 'bad' ? 6000 : 4000);
    return () => clearTimeout(id);
  }, [toast]);

  function askConfirm(title: string, message: string): Promise<boolean> {
    return new Promise((resolve) => {
      setConfirmDlg({ title, message, resolve });
    });
  }

  const handleAuthError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      setAuthUser(null);
      return true;
    }
    return false;
  }, []);

  const updateFramePrefs = useCallback((updater: (prev: StudioFramePrefs) => StudioFramePrefs) => {
    setFramePrefs((prev) => {
      const next = updater(prev);
      saveFramePrefs(next);
      return next;
    });
  }, []);

  const selectFrameItem = useCallback(
    async (frameItem: FrameItem, preserveSlots = true, rememberAsLast = true) => {
      try {
        const res = await fetch(frameItem.svgUrl, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Could not load SVG frame.');
        const blob = await res.blob();
        const parsed = await parseSvgFrame(blob, frameItem.name, frameItem.id, frameItem.tag);
        setActiveFrame(parsed);
        if (rememberAsLast) {
          updateFramePrefs((prev) => ({ ...prev, lastUsedFrameId: frameItem.id }));
        }
        setSlots((prev) => {
          const next = Array.from({ length: parsed.rowCount }, (_, i) =>
            preserveSlots && prev[i] ? prev[i] : makeEmptySlot()
          );
          if (preserveSlots && prev.length > parsed.rowCount) {
            prev.slice(parsed.rowCount).forEach(revokeSlot);
          } else if (!preserveSlots) {
            prev.forEach(revokeSlot);
          }
          return next;
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not load frame.', 'bad');
      }
    },
    [showToast, updateFramePrefs]
  );

  // Check existing saved session on load
  useEffect(() => {
    let cancelled = false;
    api<AuthStatus>('GET', '/api/auth/status')
      .then((status) => {
        if (cancelled) return;
        setAuthUser(status.authenticated ? status.user : null);
      })
      .catch(() => {
        if (!cancelled) {
          setAuthUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load workspace data once signed in
  useEffect(() => {
    if (!authUser) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const initialPrefs = loadFramePrefs();
    api<BootstrapResponse>('GET', '/api/bootstrap')
      .then(async (data) => {
        if (cancelled) return;
        setFrames(data.frames);
        setPhotos(data.photos);
        setStrips(data.midsnapped);
        setLog(data.log);
        setCache(data.cache);
        setShareConfig(data.share);
        if (data.frames.length > 0 && initialPrefs.mode !== 'clear') {
          let preferred: FrameItem | undefined;
          if (initialPrefs.mode === 'pinned' && initialPrefs.pinnedFrameId) {
            preferred = data.frames.find((f) => f.id === initialPrefs.pinnedFrameId);
          } else if (initialPrefs.lastUsedFrameId) {
            preferred = data.frames.find((f) => f.id === initialPrefs.lastUsedFrameId);
          }
          await selectFrameItem(preferred ?? data.frames[0], false, false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (!handleAuthError(err)) {
          showToast(err instanceof Error ? err.message : 'Failed to load workspace.', 'bad');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authUser, handleAuthError, selectFrameItem, showToast]);

  async function handleLogout() {
    try {
      await api('POST', '/api/auth/logout');
    } catch {
      // ignore
    }
    setSlots((prev) => {
      prev.forEach(revokeSlot);
      return [];
    });
    setActiveFrame(null);
    setActiveStripModal(null);
    setAuthUser(null);
    setTab('studio');
  }

  // Frame CRUD
  async function handleUploadFrameFile(file: File, tag = '', selectAfter = false) {
    try {
      const text = await file.slice(0, 4000).text();
      if (!/<svg[\s>]/i.test(text)) {
        throw new Error('Please choose a valid .svg file.');
      }
      const cleanTag = tag.trim() || file.name.replace(/\.svg$/i, '').trim() || 'Frame';
      await parseSvgFrame(file, cleanTag, null, cleanTag);
      const fd = new FormData();
      fd.append('frame', file, file.name);
      fd.append('name', cleanTag);
      fd.append('tag', cleanTag);
      const created = await api<FrameItem>('POST', '/api/frames', fd);
      setFrames((prev) => {
        const idx = prev.findIndex((f) => f.id === created.id);
        return idx >= 0 ? prev.map((f) => (f.id === created.id ? created : f)) : [...prev, created];
      });
      const updatedCache = await api<CacheStats>('GET', '/api/cache');
      setCache(updatedCache);
      if (selectAfter || !activeFrame) {
        await selectFrameItem(created, true);
      }
      showToast(`Frame "${created.tag || created.name}" ready (${created.slotCount} slots).`, 'ok');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Frame upload failed.', 'bad');
      }
    }
  }

  async function handleUpdateFrame(id: number, patch: { name?: string; tag?: string }) {
    try {
      const updated = await api<FrameItem>('PATCH', `/api/frames/${id}`, patch);
      setFrames((prev) => prev.map((f) => (f.id === id ? updated : f)));
      if (activeFrame?.frameId === id) {
        setActiveFrame((prev) =>
          prev ? { ...prev, name: updated.name, tag: updated.tag } : prev
        );
      }
      showToast('Frame updated.', 'ok');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Frame update failed.', 'bad');
      }
    }
  }

  async function handleDeleteFrame(frame: FrameItem) {
    if (frame.refCount > 0) {
      showToast(
        `Cannot delete "${frame.tag || frame.name}": used by ${frame.refCount} MIDSnapped strip(s).`,
        'bad'
      );
      return;
    }
    const ok = await askConfirm(
      'Delete frame',
      `Delete "${frame.tag || frame.name}" from your Frame Templates?`
    );
    if (!ok) return;
    try {
      await api('DELETE', `/api/frames/${frame.id}`);
      const remaining = frames.filter((f) => f.id !== frame.id);
      setFrames(remaining);
      const updatedCache = await api<CacheStats>('GET', '/api/cache');
      setCache(updatedCache);
      updateFramePrefs((prev) => ({
        ...prev,
        pinnedFrameId: prev.pinnedFrameId === frame.id ? null : prev.pinnedFrameId,
        lastUsedFrameId: prev.lastUsedFrameId === frame.id ? null : prev.lastUsedFrameId,
      }));
      if (activeFrame?.frameId === frame.id) {
        if (remaining.length > 0) {
          await selectFrameItem(remaining[0], true);
        } else {
          setActiveFrame(null);
          setSlots([]);
        }
      }
      showToast('Frame deleted.', 'ok');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Could not delete frame.', 'bad');
      }
    }
  }

  // Slot photo operations
  async function setSlotBlob(slotIdx: number, blob: Blob, photoId: number | null = null) {
    try {
      const img = await createImageBitmap(blob);
      const url = URL.createObjectURL(blob);
      setSlots((prev) =>
        prev.map((s, i) => {
          if (i !== slotIdx) return s;
          revokeSlot(s);
          return { photoId, blob, url, img, z: 1, ox: 0, oy: 0 };
        })
      );
    } catch {
      showToast('Could not decode photo. Use PNG or JPG.', 'bad');
    }
  }

  async function handleSetSlotFile(slotIdx: number, file: File) {
    await setSlotBlob(slotIdx, file, null);
  }

  async function handleReusePhotoInSlot(slotIdx: number, photo: PhotoItem) {
    try {
      const res = await fetch(photo.url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Could not load cached photo.');
      const blob = await res.blob();
      await setSlotBlob(slotIdx, blob, photo.id);
      showToast(`Loaded "${photo.name}" into Row ${slotIdx + 1}.`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load photo.', 'bad');
    }
  }

  async function handleUploadMultiplePhotos(fileList: FileList | File[]) {
    const valid = Array.from(fileList).filter(
      (f) => /^image\/(png|jpeg)$/.test(f.type) || /\.(png|jpe?g)$/i.test(f.name)
    );
    if (!valid.length || !slots.length) return;
    const order = slots
      .map((_, i) => i)
      .sort((a, b) => Number(Boolean(slots[a].img)) - Number(Boolean(slots[b].img)) || a - b);
    const count = Math.min(valid.length, order.length);
    for (let k = 0; k < count; k++) {
      await setSlotBlob(order[k], valid[k], null);
    }
  }

  function handleClearSlot(slotIdx: number) {
    setSlots((prev) =>
      prev.map((s, i) => {
        if (i !== slotIdx) return s;
        revokeSlot(s);
        return makeEmptySlot();
      })
    );
  }

  async function handleClearAllSlots() {
    const ok = await askConfirm('Clear photos', 'Remove all photos from the current strip?');
    if (!ok) return;
    setSlots((prev) => {
      prev.forEach(revokeSlot);
      return prev.map(() => makeEmptySlot());
    });
  }

  function handleSwapSlots(a: number, b: number) {
    setSlots((prev) => {
      if (a === b || !prev[a] || !prev[b]) return prev;
      const next = [...prev];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    });
  }

  function handleUpdateSlotCrop(
    slotIdx: number,
    patch: Partial<Pick<StudioSlot, 'z' | 'ox' | 'oy'>>
  ) {
    setSlots((prev) => prev.map((s, i) => (i === slotIdx ? { ...s, ...patch } : s)));
  }

  // Save or Update Strip
  async function handleSaveStrip(asNewCopy = false) {
    if (!activeFrame || saving) return;
    if (!slots.some((s) => s.img)) {
      showToast('Add at least one photo first.', 'bad');
      return;
    }

    setSaving(true);
    showToast(editingUid && !asNewCopy ? 'Updating photostrip...' : 'MIDSnapping strip...', 'work');
    try {
      const thumbBlob = await makeThumbnailBlob({
        frame: activeFrame,
        slots,
        filterPreset,
        caption,
      });

      const layout = slots.map((s) => ({
        photoId: s.photoId,
        z: s.z,
        ox: s.ox,
        oy: s.oy,
      }));

      const fd = new FormData();
      fd.append(
        'meta',
        JSON.stringify({
          frameId: activeFrame.frameId,
          frameName: activeFrame.name,
          title: stripTitle.trim() || `${activeFrame.name} Strip`,
          code: stripCode,
          filterPreset,
          caption,
          layout,
        })
      );
      fd.append('thumb', thumbBlob, 'thumb.jpg');
      if (!activeFrame.frameId) {
        fd.append('frame', activeFrame.svgBlob, `${activeFrame.name}.svg`);
      }
      slots.forEach((s, i) => {
        if (s.blob && !s.photoId) {
          fd.append(`photo${i}`, s.blob, `photo${i}.jpg`);
        }
      });

      const isUpdate = Boolean(editingUid && !asNewCopy);
      const res = await api<{
        strip: StripItem;
        log: LogItem | null;
        frames: FrameItem[];
        photos: PhotoItem[];
        cache: CacheStats;
      }>(isUpdate ? 'PUT' : 'POST', isUpdate ? `/api/snaps/${editingUid}` : '/api/snaps', fd);

      setFrames(res.frames);
      setPhotos(res.photos);
      setCache(res.cache);
      setStrips((prev) => [res.strip, ...prev.filter((x) => x.id !== res.strip.id)]);
      if (res.log) {
        setLog((prev) => [res.log!, ...prev.filter((l) => l.id !== res.log!.id)]);
      }

      const usedFrameId = res.strip.frameId;
      updateFramePrefs((prev) => ({ ...prev, lastUsedFrameId: usedFrameId }));

      setEditingUid(null);
      setStripTitle('');
      setCaption('');
      setFilterPreset('none');
      setStripCode(generateStripCode());

      if (framePrefs.mode === 'clear') {
        setSlots((prev) => {
          prev.forEach(revokeSlot);
          return [];
        });
        setActiveFrame(null);
      } else if (framePrefs.mode === 'pinned' && framePrefs.pinnedFrameId) {
        const pinned = res.frames.find((f) => f.id === framePrefs.pinnedFrameId);
        if (pinned && pinned.id !== activeFrame.frameId) {
          await selectFrameItem(pinned, false, false);
        } else {
          setSlots((prev) => {
            prev.forEach(revokeSlot);
            return prev.map(() => makeEmptySlot());
          });
        }
      } else {
        setSlots((prev) => {
          prev.forEach(revokeSlot);
          return prev.map(() => makeEmptySlot());
        });
      }

      setActiveStripModal(res.strip);
      showToast(
        isUpdate ? `Updated ${res.strip.code}.` : `Saved to MIDSnapped (${res.strip.code}).`,
        'ok'
      );
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Could not save strip.', 'bad');
      }
    } finally {
      setSaving(false);
    }
  }

  // Edit existing MIDSnapped strip in Studio
  async function handleEditStrip(strip: StripItem) {
    try {
      const targetFrame = frames.find((f) => f.id === strip.frameId);
      if (!targetFrame) throw new Error('Referenced frame not found.');
      const fRes = await fetch(targetFrame.svgUrl, { credentials: 'same-origin' });
      const svgBlob = await fRes.blob();
      const parsed = await parseSvgFrame(svgBlob, targetFrame.name, targetFrame.id, targetFrame.tag);

      const loadedSlots: StudioSlot[] = await Promise.all(
        Array.from({ length: parsed.rowCount }, async (_, i) => {
          const sl = strip.slots.find((x) => x.rowIdx === i);
          if (!sl || !sl.photoUrl) return makeEmptySlot();
          const pRes = await fetch(sl.photoUrl, { credentials: 'same-origin' });
          const blob = await pRes.blob();
          const img = await createImageBitmap(blob);
          const url = URL.createObjectURL(blob);
          return {
            photoId: sl.photoId,
            blob,
            url,
            img,
            z: sl.z || 1,
            ox: sl.ox || 0,
            oy: sl.oy || 0,
          };
        })
      );

      setSlots((prev) => {
        prev.forEach(revokeSlot);
        return loadedSlots;
      });
      setActiveFrame(parsed);
      setFilterPreset(strip.filterPreset);
      setCaption(strip.caption);
      setStripTitle(strip.title);
      setStripCode(strip.code);
      setEditingUid(strip.id);
      setTab('studio');
      showToast(`Loaded "${strip.title}" for editing.`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reopen strip.', 'bad');
    }
  }

  function handleCancelEdit() {
    setEditingUid(null);
    setStripTitle('');
    setCaption('');
    setFilterPreset('none');
    setStripCode(generateStripCode());
    setSlots((prev) => {
      prev.forEach(revokeSlot);
      return prev.map(() => makeEmptySlot());
    });
  }

  // MIDSnapped Gallery actions
  async function handleDuplicateStrip(strip: StripItem) {
    try {
      const res = await api<{
        strip: StripItem;
        log: LogItem;
        frames: FrameItem[];
        photos: PhotoItem[];
        cache: CacheStats;
      }>('POST', `/api/midsnapped/${strip.id}/duplicate`);
      setStrips((prev) => [res.strip, ...prev]);
      setLog((prev) => [res.log, ...prev]);
      setFrames(res.frames);
      setPhotos(res.photos);
      setCache(res.cache);
      showToast(`Duplicated as ${res.strip.code}.`, 'ok');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Duplicate failed.', 'bad');
      }
    }
  }

  async function handleRenameStrip(uid: string, title: string) {
    try {
      const res = await api<{ strip: StripItem; log: LogItem | null }>(
        'PATCH',
        `/api/midsnapped/${uid}`,
        { title }
      );
      setStrips((prev) => prev.map((s) => (s.id === uid ? res.strip : s)));
      if (activeStripModal?.id === uid) setActiveStripModal(res.strip);
      if (res.log) setLog((prev) => prev.map((l) => (l.id === res.log!.id ? res.log! : l)));
      showToast('Strip renamed.', 'ok');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Rename failed.', 'bad');
      }
    }
  }

  async function handleDeleteStrip(strip: StripItem) {
    const ok = await askConfirm(
      'Delete strip',
      `Remove "${strip.title}" (${strip.code}) from Strips? Any unreferenced photos or frames can then be cleared in Settings.`
    );
    if (!ok) return;
    try {
      const res = await api<{ frames: FrameItem[]; photos: PhotoItem[]; cache: CacheStats }>(
        'DELETE',
        `/api/midsnapped/${strip.id}`
      );
      setStrips((prev) => prev.filter((s) => s.id !== strip.id));
      setFrames(res.frames);
      setPhotos(res.photos);
      setCache(res.cache);
      if (activeStripModal?.id === strip.id) setActiveStripModal(null);
      if (editingUid === strip.id) handleCancelEdit();
      showToast('Strip removed from MIDSnapped.', 'ok');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Delete failed.', 'bad');
      }
    }
  }

  async function handleLogEvent(uid: string, kind: 'download' | 'print', copies = 1) {
    const res = await api<{ strip: StripItem; log: LogItem | null }>(
      'POST',
      `/api/midsnapped/${uid}/events`,
      { kind, copies }
    );
    setStrips((prev) => prev.map((s) => (s.id === uid ? res.strip : s)));
    if (activeStripModal?.id === uid) setActiveStripModal(res.strip);
    if (res.log) {
      setLog((prev) => prev.map((l) => (l.id === res.log!.id ? res.log! : l)));
    }
  }

  async function handleCreateShare(uid: string, pngBlob: Blob) {
    const fd = new FormData();
    fd.append('image', pngBlob, 'strip.png');
    const res = await api<{ url: string; expires: number }>(
      'POST',
      `/api/midsnapped/${uid}/share`,
      fd
    );
    setStrips((prev) =>
      prev.map((s) => (s.id === uid ? { ...s, link: res.url, linkExp: res.expires } : s))
    );
    setActiveStripModal((prev) =>
      prev && prev.id === uid ? { ...prev, link: res.url, linkExp: res.expires } : prev
    );
    return res;
  }

  async function handleDeleteShare(uid: string) {
    await api('DELETE', `/api/midsnapped/${uid}/share`);
    setStrips((prev) =>
      prev.map((s) => (s.id === uid ? { ...s, link: null, linkExp: null } : s))
    );
    setActiveStripModal((prev) =>
      prev && prev.id === uid ? { ...prev, link: null, linkExp: null } : prev
    );
    showToast('Online share link deleted.', 'ok');
  }

  // Photo Log CRUD
  async function handleDeleteLogEntry(id: number) {
    await api('DELETE', `/api/log/${id}`);
    setLog((prev) => prev.filter((l) => l.id !== id));
    const c = await api<CacheStats>('GET', '/api/cache');
    setCache(c);
    showToast('Log entry deleted.', 'ok');
  }

  async function handleClearLog() {
    const ok = await askConfirm(
      'Clear photo log',
      'Delete all finished photostrip records from the Photo Log? Export CSV first if needed.'
    );
    if (!ok) return;
    await api('DELETE', '/api/log');
    setLog([]);
    const c = await api<CacheStats>('GET', '/api/cache');
    setCache(c);
    showToast('Photo log cleared.', 'ok');
  }

  // Cache cleanup
  async function handleClearCache(scope: 'photos' | 'frames' | 'all' | 'expired_links') {
    try {
      const res = await api<{
        removedPhotos: number;
        removedFrames: number;
        removedExpiredLinks: number;
        freedBytes: number;
        frames: FrameItem[];
        photos: PhotoItem[];
        cache: CacheStats;
      }>('POST', '/api/cache/clear', { scope });
      setFrames(res.frames);
      setPhotos(res.photos);
      setCache(res.cache);
      if (activeFrame?.frameId && !res.frames.some((f) => f.id === activeFrame.frameId)) {
        if (res.frames.length > 0) await selectFrameItem(res.frames[0], true);
        else {
          setActiveFrame(null);
          setSlots([]);
        }
      }
      showToast(
        `Cleared ${res.removedPhotos} photo(s) and ${res.removedFrames} frame(s) (${formatBytes(res.freedBytes)} freed).`,
        'ok'
      );
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Cache cleanup failed.', 'bad');
      }
    }
  }

  function handleChangeFramePrefs(next: StudioFramePrefs) {
    updateFramePrefs(() => next);
    if (next.mode === 'pinned' && next.pinnedFrameId && !editingUid && !slots.some((s) => s.img)) {
      const target = frames.find((f) => f.id === next.pinnedFrameId);
      if (target) void selectFrameItem(target, false, false);
    }
    showToast('Default frame setting saved.', 'ok');
  }

  if (!authChecked) {
    return (
      <div className="relative flex min-h-screen items-center justify-center p-6">
        <BikiniBottomBackdrop />
        <div className="rounded-2xl border-2 border-[#0f2942] bg-[#0284c7] px-8 py-6 shadow-[0_6px_0_#0f2942]">
          <span className="sponge-title text-2xl">CHECKING SESSION...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <LoginPage
        onAuthenticated={(user) => {
          setAuthUser(user);
        }}
      />
    );
  }

  return (
    <div className="relative flex min-h-screen overflow-x-clip">
      {/* Bikini Bottom Scenery + #MIDSA1om Theme + Idle Bubbles & Flowers */}
      <BikiniBottomBackdrop />

      {/* X: Left Navigation Sidebar (Desktop sticky full height; Mobile sandwich drawer) */}
      <Sidebar
        activeTab={tab}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        user={authUser}
        onSelectTab={setTab}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      {/* Right Column: Y (Yellow Title Bar) over Z (Dynamic Context) */}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          mobileMenuOpen={mobileMenuOpen}
          onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
          onGoStudio={() => setTab('studio')}
        />

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 sm:px-6 py-6">
          {loading ? (
            <div className="rounded-2xl border-2 border-[#0f2942] bg-[#0284c7] p-12 text-center shadow-[0_5px_0_#0f2942]">
              <span className="sponge-title text-2xl">LOADING BIKINI BOTTOM STUDIO...</span>
            </div>
          ) : (
            <div key={tab} className="animate-view-enter">
              {tab === 'studio' && (
                <StudioView
                  frames={frames}
                  photos={photos}
                  activeFrame={activeFrame}
                  slots={slots}
                  filterPreset={filterPreset}
                  caption={caption}
                  stripCode={stripCode}
                  editingUid={editingUid}
                  saving={saving}
                  onSelectFrameById={async (id) => {
                    const f = frames.find((x) => x.id === id);
                    if (f) await selectFrameItem(f, true);
                  }}
                  onGoFramesPage={() => setTab('frames')}
                  onSetSlotFile={handleSetSlotFile}
                  onReusePhotoInSlot={handleReusePhotoInSlot}
                  onUploadMultiplePhotos={handleUploadMultiplePhotos}
                  onClearSlot={handleClearSlot}
                  onClearAllSlots={handleClearAllSlots}
                  onSwapSlots={handleSwapSlots}
                  onUpdateSlotCrop={handleUpdateSlotCrop}
                  onOpenWebcam={(slotIdx) => setWebcamState({ open: true, slotIdx })}
                  onSaveStrip={handleSaveStrip}
                  onCancelEdit={handleCancelEdit}
                />
              )}

              {tab === 'frames' && (
                <FramesView
                  frames={frames}
                  activeFrameId={activeFrame?.frameId ?? null}
                  onSelectFrame={async (f) => {
                    await selectFrameItem(f, true);
                    setTab('studio');
                  }}
                  onUploadFrame={(file, tag) => handleUploadFrameFile(file, tag, false)}
                  onUpdateFrame={handleUpdateFrame}
                  onDeleteFrame={handleDeleteFrame}
                />
              )}

              {tab === 'strips' && (
                <GalleryView
                  strips={strips}
                  onOpenStrip={setActiveStripModal}
                  onEditStrip={handleEditStrip}
                  onDuplicateStrip={handleDuplicateStrip}
                  onDeleteStrip={handleDeleteStrip}
                  onGoStudio={() => setTab('studio')}
                />
              )}

              {tab === 'log' && (
                <PhotoLogView
                  log={log}
                  onDeleteEntry={handleDeleteLogEntry}
                  onClearLog={handleClearLog}
                />
              )}

              {tab === 'settings' && (
                <SettingsView
                  cache={cache}
                  shareConfig={shareConfig}
                  frames={frames}
                  framePrefs={framePrefs}
                  printSettings={printSettings}
                  onChangeFramePrefs={handleChangeFramePrefs}
                  onClearCache={handleClearCache}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <WebcamBoothModal
        open={webcamState.open}
        totalSlots={slots.length}
        targetSlotIndex={webcamState.slotIdx}
        onClose={() => setWebcamState({ open: false, slotIdx: null })}
        onCapturedSlot={async (slotIdx, blob) => {
          await setSlotBlob(slotIdx, blob, null);
        }}
      />

      <StripModal
        strip={activeStripModal}
        shareConfig={shareConfig}
        printSettings={printSettings}
        onClose={() => setActiveStripModal(null)}
        onEdit={handleEditStrip}
        onDuplicate={handleDuplicateStrip}
        onRename={handleRenameStrip}
        onDelete={handleDeleteStrip}
        onLogEvent={handleLogEvent}
        onCreateShare={handleCreateShare}
        onDeleteShare={handleDeleteShare}
        onToast={showToast}
      />

      {/* Confirm Dialog */}
      {confirmDlg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f2942]/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border-2 border-[#0f2942] bg-white shadow-xl">
            <div className="border-b-2 border-[#0f2942] sponge-btn-yellow px-5 py-3 font-display text-lg font-bold text-[#0f2942]">
              {confirmDlg.title}
            </div>
            <div className="p-5 space-y-5">
              <p className="text-sm font-medium text-[#335573]">{confirmDlg.message}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    confirmDlg.resolve(false);
                    setConfirmDlg(null);
                  }}
                  className="rounded-xl border-2 border-[#bae6fd] bg-white px-4 py-2 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    confirmDlg.resolve(true);
                    setConfirmDlg(null);
                  }}
                  className="rounded-xl border-2 border-[#0f2942] bg-[#0284c7] px-4 py-2 text-xs font-bold text-white hover:bg-[#0369a1] cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Preserved Toast Notification — Centered at the Bottom */}
      {toast && (
        <div
          role={toast.tone === 'bad' ? 'alert' : 'status'}
          className={`animate-toast-in fixed bottom-24 md:bottom-6 left-1/2 z-[70] flex max-w-[92vw] sm:max-w-md items-center gap-3 rounded-full border-2 border-[#0f2942] px-4 py-2.5 text-xs font-bold shadow-[0_6px_20px_rgba(15,41,66,0.4)] ${
            toast.tone === 'bad'
              ? 'bg-gradient-to-r from-[#e11d48] to-[#9f1239] text-white'
              : toast.tone === 'work'
              ? 'bg-gradient-to-r from-[#0891b2] to-[#1d4ed8] text-white'
              : 'bg-gradient-to-r from-[#0369a1] to-[#312e81] text-white'
          }`}
        >
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#0f2942] ${
              toast.tone === 'bad'
                ? 'bg-[#ffe4e6] text-[#be123c]'
                : 'sponge-btn-yellow text-[#0f2942]'
            }`}
            aria-hidden="true"
          >
            {toast.tone === 'bad' ? (
              <AlertCircle className="h-3.5 w-3.5" />
            ) : toast.tone === 'work' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5 stroke-[2.75]" />
            )}
          </span>
          <span className="truncate sm:whitespace-normal">{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4x6 Print Root */}
      <div id="print-root" />
    </div>
  );
}

export default App;
