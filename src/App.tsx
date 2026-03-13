import React, { useState, useRef, useEffect, useCallback, createContext, useContext } from 'react';
import { Upload, Image as ImageIcon, Download, Trash2, Move, Maximize, Settings2, CheckCircle2, Archive, BarChart3, Users, Activity, LogIn, ShieldAlert, LogOut, Sun, Moon, Key, Settings, User, MessageSquare } from 'lucide-react';
import JSZip from 'jszip';
import { BrowserRouter, Routes, Route, Link, useNavigate } from 'react-router-dom';
import { Login, Signup } from './Auth';
import { AdminDashboard } from './Admin';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(prev => prev === 'light' ? 'dark' : 'light');

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}

type Photo = {
  id: string;
  file: File;
  dataUrl: string;
  width: number;
  height: number;
  logoPos: { x: number; y: number }; // 0 to 1
  logoScale: number; // 0 to 1 (relative to photo width)
  logoOpacity: number; // 0 to 1
};

type Logo = {
  file: File;
  originalDataUrl: string;
  dataUrl: string;
  width: number;
  height: number;
  ratio: number;
};

const loadImage = (file: File): Promise<{ dataUrl: string; width: number; height: number }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      const img = new Image();
      img.onload = () => resolve({ dataUrl, width: img.width, height: img.height });
      img.onerror = reject;
      img.src = dataUrl;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

function WatermarkApp() {
  const { theme, toggleTheme } = useTheme();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [logo, setLogo] = useState<Logo | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [globalScale, setGlobalScale] = useState(0.2); // Default 20% width
  const [globalOpacity, setGlobalOpacity] = useState(1); // Default 100% opacity
  const [mobileTab, setMobileTab] = useState<'gallery' | 'edit' | 'settings'>('gallery');
  const [user, setUser] = useState<any>(null);
  const [showConfirmExport, setShowConfirmExport] = useState<{ type: 'zip' | 'individual' } | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', new: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState(false);
  const [removeLogoBackground, setRemoveLogoBackground] = useState(false);
  const mobileSettingsMenuRef = useRef<HTMLDivElement>(null);
  const desktopSettingsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedOutsideMobile = !mobileSettingsMenuRef.current || !mobileSettingsMenuRef.current.contains(target);
      const clickedOutsideDesktop = !desktopSettingsMenuRef.current || !desktopSettingsMenuRef.current.contains(target);
      
      if (clickedOutsideMobile && clickedOutsideDesktop) {
        setShowSettingsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const initSession = async () => {
      let sessionId = localStorage.getItem('sessionId');
      if (!sessionId) {
        try {
          const res = await fetch('/api/auth/guest', { method: 'POST' });
          const data = await res.json();
          if (data.success) {
            localStorage.setItem('sessionId', data.sessionId);
            sessionId = data.sessionId;
          }
        } catch (e) {
          console.error('Failed to create guest session', e);
        }
      } else {
        // Check if logged in
        try {
          const res = await fetch('/api/auth/me', {
            headers: { 'x-session-id': sessionId }
          });
          const data = await res.json();
          if (data.user) {
            setUser(data.user);
          }
        } catch (e) {
          console.error('Failed to fetch user', e);
        }
      }
      
      fetch('/api/analytics/visit', { 
        method: 'POST',
        headers: sessionId ? { 'x-session-id': sessionId } : {}
      }).catch(console.error);
    };
    
    initSession();

    // Heartbeat to keep session active
    const heartbeat = setInterval(() => {
      const sessionId = localStorage.getItem('sessionId');
      if (sessionId) {
        fetch('/api/analytics/visit', { 
          method: 'POST',
          headers: { 'x-session-id': sessionId }
        }).catch(() => {});
      }
    }, 30000); // Every 30 seconds

    // Check if session is terminated
    const sessionCheck = setInterval(async () => {
      const sessionId = localStorage.getItem('sessionId');
      if (sessionId) {
        try {
          const res = await fetch('/api/auth/check', {
            headers: { 'x-session-id': sessionId }
          });
          const data = await res.json();
          if (data.terminated) {
            localStorage.removeItem('sessionId');
            window.location.reload(); // Refresh to trigger guest session or login redirect
          }
        } catch (e) {}
      }
    }, 5000); // Every 5 seconds

    return () => {
      clearInterval(heartbeat);
      clearInterval(sessionCheck);
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (!files.length) return;

    const newPhotos: Photo[] = [];
    for (const file of files) {
      try {
        const { dataUrl, width, height } = await loadImage(file);
        newPhotos.push({
          id: Math.random().toString(36).substring(7),
          file,
          dataUrl,
          width,
          height,
          logoPos: { x: 0.5, y: 0.5 }, // Center by default
          logoScale: globalScale,
          logoOpacity: globalOpacity,
        });
      } catch (err) {
        console.error("Failed to load image", file.name, err);
      }
    }

    setPhotos((prev) => [...prev, ...newPhotos]);
    if (!selectedPhotoId && newPhotos.length > 0) {
      setSelectedPhotoId(newPhotos[0].id);
    }
    
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processLogoBackground = (dataUrl: string, removeBg: boolean): Promise<string> => {
    if (!removeBg) return Promise.resolve(dataUrl);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // If pixel is close to white
          if (r > 240 && g > 240 && b > 240) {
            data[i + 3] = 0; // Set alpha to 0
          }
        }
        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = dataUrl;
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const { dataUrl, width, height } = await loadImage(file);
      const processedDataUrl = await processLogoBackground(dataUrl, removeLogoBackground);
      setLogo({
        file,
        originalDataUrl: dataUrl,
        dataUrl: processedDataUrl,
        width,
        height,
        ratio: width / height,
      });
    } catch (err) {
      console.error("Failed to load logo", file.name, err);
    }
    
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  useEffect(() => {
    if (logo) {
      processLogoBackground(logo.originalDataUrl, removeLogoBackground).then(processedDataUrl => {
        setLogo(prev => prev ? { ...prev, dataUrl: processedDataUrl } : null);
      });
    }
  }, [removeLogoBackground]);

  const removePhoto = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    if (selectedPhotoId === id) {
      setSelectedPhotoId(photos.find((p) => p.id !== id)?.id || null);
    }
  };

  const updateSelectedPhoto = (updates: Partial<Photo>) => {
    if (!selectedPhotoId) return;
    setPhotos((prev) =>
      prev.map((p) => (p.id === selectedPhotoId ? { ...p, ...updates } : p))
    );
  };

  const applyGlobalScale = (scale: number) => {
    setGlobalScale(scale);
    setPhotos((prev) => prev.map((p) => ({ ...p, logoScale: scale })));
  };

  const applyGlobalOpacity = (opacity: number) => {
    setGlobalOpacity(opacity);
    setPhotos((prev) => prev.map((p) => ({ ...p, logoOpacity: opacity })));
  };

  const applyGlobalPosition = () => {
    const selected = photos.find((p) => p.id === selectedPhotoId);
    if (!selected) return;
    setPhotos((prev) => prev.map((p) => ({ ...p, logoPos: { ...selected.logoPos } })));
  };

  const exportPhotos = async () => {
    if (!logo || photos.length === 0) return;
    setIsExporting(true);

    try {
      // Load logo image once
      const logoImg = new Image();
      logoImg.src = logo.dataUrl;
      await new Promise((resolve) => { logoImg.onload = resolve; });

      for (const photo of photos) {
        const canvas = document.createElement('canvas');
        canvas.width = photo.width;
        canvas.height = photo.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        // Draw photo
        const photoImg = new Image();
        photoImg.src = photo.dataUrl;
        await new Promise((resolve) => { photoImg.onload = resolve; });
        ctx.drawImage(photoImg, 0, 0);

        // Draw logo
        const logoRenderWidth = photo.width * photo.logoScale;
        const logoRenderHeight = logoRenderWidth / logo.ratio;
        
        // logoPos is the center of the logo
        const logoX = (photo.width * photo.logoPos.x) - (logoRenderWidth / 2);
        const logoY = (photo.height * photo.logoPos.y) - (logoRenderHeight / 2);

        ctx.globalAlpha = photo.logoOpacity;
        ctx.drawImage(logoImg, logoX, logoY, logoRenderWidth, logoRenderHeight);
        ctx.globalAlpha = 1; // Reset

        // Download
        const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `watermarked_${photo.file.name}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        // Small delay to allow browser to process downloads
        await new Promise(r => setTimeout(r, 100));
      }
      
      // Track analytics
      const sessionId = localStorage.getItem('sessionId');
      const res = await fetch('/api/analytics/process', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-session-id': sessionId || ''
        },
        body: JSON.stringify({ count: photos.length })
      });
      
      if (!res.ok) {
        const data = await res.json();
        if (res.status === 403) {
          alert(data.error);
        }
      } else {
        setShowFeedbackModal(true);
      }
      
    } catch (err) {
      console.error("Export failed", err);
      alert("Export failed. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const exportPhotosAsZip = async () => {
    if (!logo || photos.length === 0) return;
    setIsExportingZip(true);

    try {
      const zip = new JSZip();
      
      // Load logo image once
      const logoImg = new Image();
      logoImg.src = logo.dataUrl;
      await new Promise((resolve) => { logoImg.onload = resolve; });

      for (const photo of photos) {
        const canvas = document.createElement('canvas');
        canvas.width = photo.width;
        canvas.height = photo.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        // Draw photo
        const photoImg = new Image();
        photoImg.src = photo.dataUrl;
        await new Promise((resolve) => { photoImg.onload = resolve; });
        ctx.drawImage(photoImg, 0, 0);

        // Draw logo
        const logoRenderWidth = photo.width * photo.logoScale;
        const logoRenderHeight = logoRenderWidth / logo.ratio;
        
        // logoPos is the center of the logo
        const logoX = (photo.width * photo.logoPos.x) - (logoRenderWidth / 2);
        const logoY = (photo.height * photo.logoPos.y) - (logoRenderHeight / 2);

        ctx.globalAlpha = photo.logoOpacity;
        ctx.drawImage(logoImg, logoX, logoY, logoRenderWidth, logoRenderHeight);
        ctx.globalAlpha = 1; // Reset

        // Get blob
        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95);
        });

        if (blob) {
          zip.file(`watermarked_${photo.file.name}`, blob);
        }
      }

      const zipContent = await zip.generateAsync({ type: 'blob' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zipContent);
      a.download = 'watermarked_photos.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);

      // Track analytics
      const sessionId = localStorage.getItem('sessionId');
      const res = await fetch('/api/analytics/process', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-session-id': sessionId || ''
        },
        body: JSON.stringify({ count: photos.length })
      });

      if (!res.ok) {
        const data = await res.json();
        if (res.status === 403) {
          alert(data.error);
        }
      } else {
        setShowFeedbackModal(true);
      }

    } catch (err) {
      console.error("Export failed", err);
      alert("Export failed. Please try again.");
    } finally {
      setIsExportingZip(false);
    }
  };

  const selectedPhoto = photos.find((p) => p.id === selectedPhotoId);

  // Dragging & Resizing logic
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef<{ 
    x: number; 
    y: number; 
    startPos: { x: number; y: number };
    startScale: number;
    handle?: 'nw' | 'ne' | 'sw' | 'se';
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent, handle?: 'nw' | 'ne' | 'sw' | 'se') => {
    if (!selectedPhoto || !logo) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    
    if (handle) {
      setIsResizing(true);
    } else {
      setIsDragging(true);
    }

    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startPos: { ...selectedPhoto.logoPos },
      startScale: selectedPhoto.logoScale,
      handle
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if ((!isDragging && !isResizing) || !dragStartRef.current || !selectedPhoto || !imageContainerRef.current) return;
    
    const rect = imageContainerRef.current.getBoundingClientRect();
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (isDragging) {
      // Convert pixel delta to percentage delta
      const dxPct = dx / rect.width;
      const dyPct = dy / rect.height;

      let newX = dragStartRef.current.startPos.x + dxPct;
      let newY = dragStartRef.current.startPos.y + dyPct;

      // Clamp to 0-1
      newX = Math.max(0, Math.min(1, newX));
      newY = Math.max(0, Math.min(1, newY));

      updateSelectedPhoto({ logoPos: { x: newX, y: newY } });
    } else if (isResizing) {
      // Resizing logic - scale is relative to photo width
      // We'll use the horizontal distance to determine scale change
      const handle = dragStartRef.current.handle;
      let scaleChange = 0;
      
      // If dragging right handles, positive dx increases scale
      // If dragging left handles, negative dx increases scale
      if (handle === 'ne' || handle === 'se') {
        scaleChange = (dx / rect.width) * 2; // *2 because logo is centered
      } else if (handle === 'nw' || handle === 'sw') {
        scaleChange = -(dx / rect.width) * 2;
      }

      let newScale = dragStartRef.current.startScale + scaleChange;
      newScale = Math.max(0.05, Math.min(0.9, newScale));
      
      updateSelectedPhoto({ logoScale: newScale });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDragging || isResizing) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      setIsDragging(false);
      setIsResizing(false);
      dragStartRef.current = null;
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (passwordForm.new !== passwordForm.confirm) {
      setPasswordError("New passwords don't match");
      return;
    }

    if (passwordForm.new.length < 6) {
      setPasswordError("New password must be at least 6 characters");
      return;
    }

    setIsChangingPassword(true);
    try {
      const sessionId = localStorage.getItem('sessionId');
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-session-id': sessionId || ''
        },
        body: JSON.stringify({
          currentPassword: passwordForm.current,
          newPassword: passwordForm.new
        })
      });

      const data = await res.json();
      if (res.ok) {
        setPasswordSuccess('Password changed successfully!');
        setPasswordForm({ current: '', new: '', confirm: '' });
        setTimeout(() => {
          setShowChangePassword(false);
          setPasswordSuccess('');
        }, 2000);
      } else {
        setPasswordError(data.error || 'Failed to change password');
      }
    } catch (err) {
      setPasswordError('Network error');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="flex flex-col md:flex-row h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 font-sans overflow-hidden transition-colors duration-300">
      {/* Hidden Inputs */}
      <input type="file" accept="image/png" className="hidden" ref={logoInputRef} onChange={handleLogoUpload} />
      <input type="file" accept="image/*" multiple className="hidden" ref={fileInputRef} onChange={handlePhotoUpload} />

      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 shrink-0 z-20">
        <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
          Watermark Pro
        </h1>
        <div className="flex gap-2">
          <div className="relative" ref={mobileSettingsMenuRef}>
            <button 
              onClick={() => setShowSettingsMenu(!showSettingsMenu)}
              className="p-2 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 rounded-lg text-zinc-600 dark:text-zinc-300 flex items-center gap-2"
            >
              <Settings className="w-4 h-4" />
            </button>
            
            {showSettingsMenu && (
              <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-zinc-900 rounded-xl shadow-xl border border-zinc-200 dark:border-zinc-800 py-1 z-50">
                {user ? (
                  <>
                    <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Signed in as</p>
                      <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{user.username}</p>
                    </div>
                    
                    {user.role === 'admin' && (
                      <Link to="/admin" className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" /> Admin Dashboard
                      </Link>
                    )}
                    
                    <button 
                      onClick={() => { setShowSettingsMenu(false); setShowChangePassword(true); }}
                      className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                    >
                      <Key className="w-4 h-4" /> Change Password
                    </button>
                  </>
                ) : (
                  <Link to="/login" className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                    <LogIn className="w-4 h-4" /> Sign In
                  </Link>
                )}
                
                <div className="border-t border-zinc-200 dark:border-zinc-800 my-1"></div>
                
                <button 
                  onClick={() => { setShowSettingsMenu(false); setShowFeedbackModal(true); }}
                  className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" /> Feedback
                </button>

                <button 
                  onClick={() => { toggleTheme(); setShowSettingsMenu(false); }}
                  className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  {theme === 'light' ? <><Moon className="w-4 h-4" /> Dark Mode</> : <><Sun className="w-4 h-4" /> Light Mode</>}
                </button>

                {user && (
                  <>
                    <div className="border-t border-zinc-200 dark:border-zinc-800 my-1"></div>
                    <button 
                      onClick={() => { localStorage.removeItem('sessionId'); window.location.reload(); }}
                      className="w-full px-4 py-2 text-sm text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            onClick={() => setShowConfirmExport({ type: 'zip' })}
            disabled={photos.length === 0 || !logo || isExporting || isExportingZip}
            className="p-2 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-50 rounded-lg text-zinc-600 dark:text-zinc-300"
          >
            {isExportingZip ? <div className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" /> : <Archive className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setShowConfirmExport({ type: 'individual' })}
            disabled={photos.length === 0 || !logo || isExporting || isExportingZip}
            className="p-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg flex items-center justify-center transition-colors"
          >
            {isExporting ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Download className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Desktop Sidebar */}
      <div className="hidden md:flex w-80 h-full bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 flex-col z-10 shadow-xl shrink-0 transition-colors duration-300">
        <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <h1 className="text-lg md:text-xl font-semibold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
            Watermark Pro
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 hidden md:block">Batch apply repositionable logos</p>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {/* Logo Upload Section */}
          <section>
            <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-300 mb-3 uppercase tracking-wider">1. Custom Logo</h2>
            {logo ? (
              <div className="relative group rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/50 p-4 flex flex-col items-center justify-center gap-3 shadow-sm">
                <div className="w-full h-24 flex items-center justify-center bg-zinc-100 dark:bg-zinc-900/50 rounded-lg border border-zinc-200 dark:border-zinc-700/50 overflow-hidden p-2">
                  <img src={logo.dataUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
                </div>
                <button
                  onClick={() => logoInputRef.current?.click()}
                  className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-white transition-colors"
                >
                  Change Logo
                </button>
              </div>
            ) : (
              <button
                onClick={() => logoInputRef.current?.click()}
                className="w-full py-8 border-2 border-dashed border-zinc-200 dark:border-zinc-700 rounded-xl flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-all"
              >
                <Upload className="w-6 h-6" />
                <span className="text-sm font-medium">Upload PNG Logo</span>
              </button>
            )}
            {logo && (
              <label className="flex items-center gap-2 mt-2 text-sm text-zinc-600 dark:text-zinc-400 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={removeLogoBackground}
                  onChange={(e) => setRemoveLogoBackground(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500 bg-white dark:bg-zinc-900"
                />
                Remove White Background
              </label>
            )}
          </section>

          {/* Photos Upload Section */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-300 uppercase tracking-wider">2. Photos</h2>
              <span className="text-xs bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 px-2 py-0.5 rounded-full">{photos.length}</span>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-3 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-700 dark:text-white rounded-xl flex items-center justify-center gap-2 text-sm font-medium transition-colors border border-zinc-200 dark:border-zinc-700 shadow-sm"
            >
              <Upload className="w-4 h-4" />
              Add Photos
            </button>

            {photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    onClick={() => setSelectedPhotoId(photo.id)}
                    className={`relative aspect-square rounded-lg overflow-hidden cursor-pointer border-2 transition-all ${
                      selectedPhotoId === photo.id ? 'border-indigo-500 scale-95' : 'border-transparent hover:border-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <img src={photo.dataUrl} alt="Thumbnail" className="w-full h-full object-cover" />
                    <button
                      onClick={(e) => removePhoto(photo.id, e)}
                      className="absolute top-1 right-1 p-1 bg-black/60 rounded-md text-zinc-300 hover:text-red-400 hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Global Settings */}
          {photos.length > 0 && logo && (
            <section className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-300 mb-4 uppercase tracking-wider flex items-center gap-2">
                <Settings2 className="w-4 h-4" />
                Batch Settings
              </h2>
              
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                    <span>Global Logo Size</span>
                    <span>{Math.round(globalScale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="0.8"
                    step="0.01"
                    value={globalScale}
                    onChange={(e) => applyGlobalScale(parseFloat(e.target.value))}
                    className="w-full accent-indigo-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                    <span>Global Opacity</span>
                    <span>{Math.round(globalOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={globalOpacity}
                    onChange={(e) => applyGlobalOpacity(parseFloat(e.target.value))}
                    className="w-full accent-indigo-500"
                  />
                </div>

                <button
                  onClick={applyGlobalPosition}
                  className="w-full py-2 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-white rounded-lg flex items-center justify-center gap-2 text-sm transition-colors border border-zinc-300 dark:border-zinc-700"
                  title="Apply the current logo position to all photos"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Apply Position to All
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Main Editor Area */}
      <div className="flex-1 bg-zinc-100 dark:bg-zinc-950 relative flex flex-col min-h-0 transition-colors duration-300">
        {/* Top Right Actions (Desktop Only) */}
        <div className="hidden md:flex absolute top-4 right-4 z-30 items-center gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 rounded-xl p-1.5 shadow-xl">
            <div className="relative" ref={desktopSettingsMenuRef}>
              <button 
                onClick={() => setShowSettingsMenu(!showSettingsMenu)}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-600 dark:text-zinc-300 transition-colors flex items-center gap-2"
              >
                <Settings className="w-4 h-4" />
              </button>

              {showSettingsMenu && (
                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-zinc-900 rounded-xl shadow-xl border border-zinc-200 dark:border-zinc-800 py-1 z-50 pointer-events-auto">
                  {user ? (
                    <>
                      <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800">
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">Signed in as</p>
                        <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{user.username}</p>
                      </div>
                      
                      {user.role === 'admin' && (
                        <Link to="/admin" className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4" /> Admin Dashboard
                        </Link>
                      )}
                      
                      <button 
                        onClick={() => { setShowSettingsMenu(false); setShowChangePassword(true); }}
                        className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                      >
                        <Key className="w-4 h-4" /> Change Password
                      </button>
                    </>
                  ) : (
                    <Link to="/login" className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                      <LogIn className="w-4 h-4" /> Sign In
                    </Link>
                  )}
                  
                  <div className="border-t border-zinc-200 dark:border-zinc-800 my-1"></div>
                  
                  <button 
                    onClick={() => { setShowSettingsMenu(false); setShowFeedbackModal(true); }}
                    className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4" /> Feedback
                  </button>

                  <button 
                    onClick={() => { toggleTheme(); setShowSettingsMenu(false); }}
                    className="w-full px-4 py-2 text-sm text-left text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                  >
                    {theme === 'light' ? <><Moon className="w-4 h-4" /> Dark Mode</> : <><Sun className="w-4 h-4" /> Light Mode</>}
                  </button>

                  {user && (
                    <>
                      <div className="border-t border-zinc-200 dark:border-zinc-800 my-1"></div>
                      <button 
                        onClick={() => { localStorage.removeItem('sessionId'); window.location.reload(); }}
                        className="w-full px-4 py-2 text-sm text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center gap-2"
                      >
                        <LogOut className="w-4 h-4" /> Sign Out
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          
          <div className="pointer-events-auto flex items-center gap-2 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 rounded-xl p-1.5 shadow-xl">
            <button
              onClick={() => setShowConfirmExport({ type: 'zip' })}
              disabled={photos.length === 0 || !logo || isExporting || isExportingZip}
              className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 rounded-lg text-zinc-600 dark:text-zinc-300 transition-colors"
              title="Download as ZIP"
            >
              {isExportingZip ? <div className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" /> : <Archive className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setShowConfirmExport({ type: 'individual' })}
              disabled={photos.length === 0 || !logo || isExporting || isExportingZip}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
            >
              {isExporting ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Download className="w-4 h-4" />}
              Export
            </button>
          </div>
        </div>

        {selectedPhoto && logo ? (
          <>
            {/* Top Toolbar (Desktop Only) */}
            <div className="hidden md:flex absolute top-4 left-4 right-auto p-0 justify-start items-center z-20 pointer-events-none">
              <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2 pointer-events-auto flex items-center gap-4 shadow-xl">
                <div className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
                  <Maximize className="w-4 h-4" />
                  <span>Size</span>
                  <input
                    type="range"
                    min="0.05"
                    max="0.8"
                    step="0.01"
                    value={selectedPhoto.logoScale}
                    onChange={(e) => updateSelectedPhoto({ logoScale: parseFloat(e.target.value) })}
                    className="w-24 accent-indigo-500"
                  />
                  <span className="w-8 text-right text-xs">{Math.round(selectedPhoto.logoScale * 100)}%</span>
                </div>
                
                <div className="w-px h-6 bg-zinc-200 dark:bg-zinc-700"></div>
                
                <div className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
                  <span>Opacity</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={selectedPhoto.logoOpacity}
                    onChange={(e) => updateSelectedPhoto({ logoOpacity: parseFloat(e.target.value) })}
                    className="w-24 accent-indigo-500"
                  />
                  <span className="w-8 text-right text-xs">{Math.round(selectedPhoto.logoOpacity * 100)}%</span>
                </div>
                
                <div className="w-px h-6 bg-zinc-200 dark:bg-zinc-700 mx-2"></div>
                
                <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
                  <Move className="w-4 h-4" />
                  Drag logo to reposition
                </div>
              </div>
            </div>

            {/* Canvas Area */}
            <div className="flex-1 p-2 md:p-8 flex items-center justify-center overflow-hidden relative">
              {/* We calculate the exact dimensions to render the image so we can overlay the logo accurately */}
              <div 
                ref={imageContainerRef}
                className="relative shadow-2xl ring-1 ring-black/5 dark:ring-white/10 select-none"
                style={{
                  // Use aspect ratio to size the container naturally within flex bounds
                  aspectRatio: `${selectedPhoto.width} / ${selectedPhoto.height}`,
                  maxHeight: '100%',
                  maxWidth: '100%',
                }}
              >
                <img
                  src={selectedPhoto.dataUrl}
                  alt="Selected"
                  className="w-full h-full object-contain block pointer-events-none"
                  draggable={false}
                />
                
                {/* Logo Overlay */}
                <div
                  className="absolute cursor-move touch-none group"
                  style={{
                    width: `${selectedPhoto.logoScale * 100}%`,
                    left: `${selectedPhoto.logoPos.x * 100}%`,
                    top: `${selectedPhoto.logoPos.y * 100}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  onPointerDown={(e) => handlePointerDown(e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  <div className={`absolute inset-0 border-2 border-indigo-500 border-dashed rounded-sm opacity-0 group-hover:opacity-100 transition-opacity ${isDragging || isResizing ? 'opacity-100 bg-indigo-500/10' : ''}`} />
                  
                  {/* Resize Handles */}
                  {(isDragging || isResizing || true) && (
                    <>
                      <div 
                        onPointerDown={(e) => handlePointerDown(e, 'nw')}
                        className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-indigo-500 rounded-full cursor-nw-resize z-10 opacity-0 group-hover:opacity-100 transition-opacity" 
                      />
                      <div 
                        onPointerDown={(e) => handlePointerDown(e, 'ne')}
                        className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-indigo-500 rounded-full cursor-ne-resize z-10 opacity-0 group-hover:opacity-100 transition-opacity" 
                      />
                      <div 
                        onPointerDown={(e) => handlePointerDown(e, 'sw')}
                        className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-indigo-500 rounded-full cursor-sw-resize z-10 opacity-0 group-hover:opacity-100 transition-opacity" 
                      />
                      <div 
                        onPointerDown={(e) => handlePointerDown(e, 'se')}
                        className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-indigo-500 rounded-full cursor-se-resize z-10 opacity-0 group-hover:opacity-100 transition-opacity" 
                      />
                    </>
                  )}

                  <img
                    src={logo.dataUrl}
                    alt="Logo Overlay"
                    className="w-full h-auto block pointer-events-none"
                    style={{ opacity: selectedPhoto.logoOpacity }}
                    draggable={false}
                  />
                  {/* Center indicator */}
                  <div className={`absolute top-1/2 left-1/2 w-2 h-2 bg-indigo-500 rounded-full -translate-x-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity ${isDragging ? 'opacity-100' : ''}`} />
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 gap-4">
            <div className="w-24 h-24 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center border border-zinc-200 dark:border-zinc-800">
              <ImageIcon className="w-10 h-10 text-zinc-400 dark:text-zinc-700" />
            </div>
            <p className="text-lg font-medium text-zinc-600 dark:text-zinc-400">
              {!logo ? 'Upload a logo to begin' : 'Upload photos to begin'}
            </p>
            <p className="text-sm max-w-sm text-center text-zinc-500 dark:text-zinc-500 px-4">
              Add your custom PNG logo and batch apply it to multiple photos. You can adjust the position and size for each photo individually.
            </p>
          </div>
        )}

        {/* Mobile Bottom Controls */}
        <div className="md:hidden bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex flex-col shrink-0 z-20 transition-colors duration-300">
          {/* Tabs */}
          <div className="flex border-b border-zinc-200 dark:border-zinc-800">
            <button onClick={() => setMobileTab('gallery')} className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors ${mobileTab === 'gallery' ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 dark:text-zinc-400'}`}>Gallery</button>
            <button onClick={() => setMobileTab('edit')} className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors ${mobileTab === 'edit' ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 dark:text-zinc-400'}`}>Edit</button>
            <button onClick={() => setMobileTab('settings')} className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors ${mobileTab === 'settings' ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 dark:text-zinc-400'}`}>Settings</button>
          </div>
          
          {/* Tab Content */}
          <div className="h-[35vh] overflow-y-auto p-4">
            {mobileTab === 'gallery' && (
              <div className="space-y-4">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-700 dark:text-white rounded-xl flex items-center justify-center gap-2 text-sm font-medium transition-colors border border-zinc-200 dark:border-zinc-700 shadow-sm"
                >
                  <Upload className="w-4 h-4" />
                  Add Photos
                </button>
                {photos.length > 0 ? (
                  <div className="grid grid-cols-4 gap-2">
                    {photos.map((photo) => (
                      <div
                        key={photo.id}
                        onClick={() => setSelectedPhotoId(photo.id)}
                        className={`relative aspect-square rounded-lg overflow-hidden cursor-pointer border-2 transition-all ${
                          selectedPhotoId === photo.id ? 'border-indigo-500 scale-95' : 'border-transparent hover:border-zinc-600'
                        }`}
                      >
                        <img src={photo.dataUrl} alt="Thumbnail" className="w-full h-full object-cover" />
                        <button
                          onClick={(e) => removePhoto(photo.id, e)}
                          className="absolute top-1 right-1 p-1 bg-black/60 rounded-md text-zinc-300 hover:text-red-400 hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center text-zinc-500 dark:text-zinc-500 text-sm py-8">No photos added yet.</div>
                )}
              </div>
            )}

            {mobileTab === 'edit' && (
              <div className="space-y-6">
                {selectedPhoto && logo ? (
                  <>
                    <div className="text-center text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                      <Move className="w-3 h-3" /> Drag logo on image to reposition
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                        <span>Size</span>
                        <span>{Math.round(selectedPhoto.logoScale * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="0.8"
                        step="0.01"
                        value={selectedPhoto.logoScale}
                        onChange={(e) => updateSelectedPhoto({ logoScale: parseFloat(e.target.value) })}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                        <span>Opacity</span>
                        <span>{Math.round(selectedPhoto.logoOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="1"
                        step="0.05"
                        value={selectedPhoto.logoOpacity}
                        onChange={(e) => updateSelectedPhoto({ logoOpacity: parseFloat(e.target.value) })}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                  </>
                ) : (
                  <div className="text-center text-zinc-500 dark:text-zinc-500 text-sm py-8">
                    {!logo ? 'Upload a logo in Settings first.' : 'Select a photo in Gallery first.'}
                  </div>
                )}
              </div>
            )}

            {mobileTab === 'settings' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-3">Custom Logo</h3>
                  {logo ? (
                    <div className="relative group rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/50 p-4 flex flex-col items-center justify-center gap-3 shadow-sm">
                      <div className="w-full h-20 flex items-center justify-center bg-zinc-100 dark:bg-zinc-900/50 rounded-lg border border-zinc-200 dark:border-zinc-700/50 overflow-hidden p-2">
                        <img src={logo.dataUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
                      </div>
                      <button
                        onClick={() => logoInputRef.current?.click()}
                        className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-white transition-colors"
                      >
                        Change Logo
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => logoInputRef.current?.click()}
                      className="w-full py-6 border-2 border-dashed border-zinc-200 dark:border-zinc-700 rounded-xl flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-all"
                    >
                      <Upload className="w-5 h-5" />
                      <span className="text-sm font-medium">Upload PNG Logo</span>
                    </button>
                  )}
                  {logo && (
                    <label className="flex items-center gap-2 mt-2 text-sm text-zinc-600 dark:text-zinc-400 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={removeLogoBackground}
                        onChange={(e) => setRemoveLogoBackground(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500 bg-white dark:bg-zinc-900"
                      />
                      Remove White Background
                    </label>
                  )}
                </div>

                {photos.length > 0 && logo && (
                  <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                    <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-2">
                      <Settings2 className="w-4 h-4" /> Batch Settings
                    </h3>
                    <div>
                      <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                        <span>Global Size</span>
                        <span>{Math.round(globalScale * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="0.8"
                        step="0.01"
                        value={globalScale}
                        onChange={(e) => applyGlobalScale(parseFloat(e.target.value))}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                        <span>Global Opacity</span>
                        <span>{Math.round(globalOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="1"
                        step="0.05"
                        value={globalOpacity}
                        onChange={(e) => applyGlobalOpacity(parseFloat(e.target.value))}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <button
                      onClick={applyGlobalPosition}
                      className="w-full py-2 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-white rounded-lg flex items-center justify-center gap-2 text-sm transition-colors border border-zinc-300 dark:border-zinc-700"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Apply Position to All
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Change Password Modal */}
      {showChangePassword && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-zinc-200 dark:border-zinc-800">
            <h3 className="text-lg font-semibold mb-4 text-zinc-900 dark:text-white flex items-center gap-2">
              <Key className="w-5 h-5 text-indigo-500" />
              Change Password
            </h3>
            
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={passwordForm.current}
                  onChange={e => setPasswordForm(prev => ({ ...prev, current: e.target.value }))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-zinc-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={passwordForm.new}
                  onChange={e => setPasswordForm(prev => ({ ...prev, new: e.target.value }))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-zinc-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={passwordForm.confirm}
                  onChange={e => setPasswordForm(prev => ({ ...prev, confirm: e.target.value }))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-zinc-900 dark:text-white"
                />
              </div>

              {passwordError && (
                <div className="text-xs text-red-500 bg-red-500/10 p-2 rounded border border-red-500/20">
                  {passwordError}
                </div>
              )}
              {passwordSuccess && (
                <div className="text-xs text-emerald-500 bg-emerald-500/10 p-2 rounded border border-emerald-500/20">
                  {passwordSuccess}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className="flex-1 px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl text-sm font-medium transition-colors text-zinc-900 dark:text-white"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isChangingPassword}
                  className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-sm font-medium transition-colors flex items-center justify-center"
                >
                  {isChangingPassword ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmExport && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-zinc-200 dark:border-zinc-800">
            <h3 className="text-lg font-semibold mb-2">Confirm Export</h3>
            <p className="text-zinc-500 dark:text-zinc-400 text-sm mb-6">
              You are about to process {photos.length} photos. This will download {showConfirmExport.type === 'zip' ? 'a single ZIP file' : `${photos.length} individual files`}.
            </p>
            <div className="flex gap-3">
              <button 
                onClick={() => setShowConfirmExport(null)}
                className="flex-1 px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  const type = showConfirmExport.type;
                  setShowConfirmExport(null);
                  if (type === 'zip') exportPhotosAsZip();
                  else exportPhotos();
                }}
                className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-medium transition-colors"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedbackModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-zinc-200 dark:border-zinc-800 relative">
            {feedbackSuccess ? (
              <div className="text-center py-4">
                <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-semibold mb-2">Thank You!</h3>
                <p className="text-zinc-500 dark:text-zinc-400 text-sm mb-6">
                  Your feedback helps us improve Watermark Pro.
                </p>
                <button 
                  onClick={() => {
                    setShowFeedbackModal(false);
                    setFeedbackSuccess(false);
                    setFeedbackMessage('');
                  }}
                  className="w-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl text-sm font-medium transition-colors"
                >
                  Close
                </button>
              </div>
            ) : (
              <>
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-indigo-500" />
                  Send Feedback
                </h3>
                <p className="text-zinc-500 dark:text-zinc-400 text-sm mb-4">
                  How was your experience? Let us know what we can improve.
                </p>
                <textarea
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value)}
                  placeholder="Tell us what you think..."
                  className="w-full h-32 px-3 py-2 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none mb-4"
                />
                <div className="flex gap-3">
                  <button 
                    onClick={() => {
                      setShowFeedbackModal(false);
                      setFeedbackMessage('');
                    }}
                    disabled={isSubmittingFeedback}
                    className="flex-1 px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={async () => {
                      if (!feedbackMessage.trim()) return;
                      setIsSubmittingFeedback(true);
                      try {
                        const sessionId = localStorage.getItem('sessionId');
                        const res = await fetch('/api/feedback', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            'x-session-id': sessionId || ''
                          },
                          body: JSON.stringify({ message: feedbackMessage })
                        });
                        if (res.ok) {
                          setFeedbackSuccess(true);
                        } else {
                          alert('Failed to submit feedback. Please try again later.');
                        }
                      } catch (e) {
                        alert('Failed to submit feedback. Please try again later.');
                      } finally {
                        setIsSubmittingFeedback(false);
                      }
                    }}
                    disabled={!feedbackMessage.trim() || isSubmittingFeedback}
                    className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isSubmittingFeedback ? 'Sending...' : 'Submit'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AnalyticsDashboard() {
  const [stats, setStats] = useState<{ page_visits: number; images_processed: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/analytics')
      .then((res) => res.json())
      .then((data) => {
        setStats(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to fetch analytics', err);
        setLoading(false);
      });
  }, []);

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 font-sans p-8 transition-colors duration-300">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-8">
          <BarChart3 className="w-8 h-8 text-indigo-600 dark:text-indigo-500" />
          <h1 className="text-3xl font-semibold tracking-tight">Analytics Dashboard</h1>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex items-start gap-4 shadow-xl">
              <div className="p-3 bg-indigo-500/10 rounded-xl">
                <Users className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-1">Total Page Visits</p>
                <p className="text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  {stats?.page_visits?.toLocaleString() || 0}
                </p>
              </div>
            </div>

            <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex items-start gap-4 shadow-xl">
              <div className="p-3 bg-emerald-500/10 rounded-xl">
                <ImageIcon className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-1">Images Processed</p>
                <p className="text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  {stats?.images_processed?.toLocaleString() || 0}
                </p>
              </div>
            </div>
            
            <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex items-start gap-4 shadow-xl md:col-span-2">
              <div className="p-3 bg-blue-500/10 rounded-xl">
                <Activity className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-1">System Status</p>
                <p className="text-lg font-medium text-zinc-700 dark:text-zinc-200">
                  Analytics tracking is active and running normally.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<WatermarkApp />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/views" element={<AnalyticsDashboard />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
