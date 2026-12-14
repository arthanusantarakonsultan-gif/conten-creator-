import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Download,
  ShieldCheck,
  Menu,
  X,
  RotateCcw,
  LogOut,
  Copy,
  Check,
  Eye,
  EyeOff,
  ShoppingBag,
  Zap,
  TrendingUp,
  ChevronDown,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import TikTokDownloader from '../tools/TikTokDownloader';
import TrendVideoTool from '../tools/TrendVideoTool';
import ProductViewTool from '../tools/ProductViewTool';
import HistoryModal from '../modals/HistoryModal';
import AntiLimitModal from '../modals/AntiLimitModal';
import { getHistoryCount, HistoryItem } from '../../lib/history';
import { UserSession } from '../../types/index';
import { maskAccessCode } from '../../utils/maskAccessCode';
import { formatRemainingTime } from '../../utils/formatRemainingTime';
import { getClients, ClientItem } from '../../lib/admin/clients';
import { reportActiveGenerationStatus } from '../../events/generationEvent';
import {
  WORKSPACE_TOOLS,
  WorkspaceToolId,
  isWorkspaceToolId,
  getWorkspaceToolLabel,
  resolveRestoreTabForHistoryItem,
} from '../../lib/workspaceTools';

interface UserLayoutProps {
  session: UserSession;
  onLogout: () => void;
  onGoToAdmin?: () => void;
}

const TOOL_ICONS: Record<WorkspaceToolId, React.ComponentType<{ className?: string }>> = {
  tiktok: Download,
  trend: TrendingUp,
  product_view: ShoppingBag,
};

export default function UserLayout({ session, onLogout, onGoToAdmin }: UserLayoutProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceToolId>('tiktok');
  const [productViewInitialInput, setProductViewInitialInput] = useState<string>('');

  // Modals state
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [isAntiLimitOpen, setIsAntiLimitOpen] = useState<boolean>(false);
  const [historyBadge, setHistoryBadge] = useState<number>(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Client & Access Code Security States
  const [clientData, setClientData] = useState<ClientItem | null>(null);
  const [showFullCode, setShowFullCode] = useState<boolean>(false);
  const [copiedAccessCode, setCopiedAccessCode] = useState<boolean>(false);

  useEffect(() => {
    const loadClientInfo = () => {
      const clients = getClients();
      const found = clients.find((c) => c.accessCode.toUpperCase() === session.code.toUpperCase());
      if (found) {
        setClientData(found);
      } else {
        setClientData({
          id: 'session_client',
          accessCode: session.code,
          name: session.role === 'admin' ? 'Administrator' : 'Klien Satset',
          packageId: 'bulanan',
          packageName: 'Akses Bulanan (VIP)',
          price: 149000,
          startDate: new Date().toISOString(),
          expiryDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
          role: session.role === 'admin' ? 'admin' : 'user',
          allowedFeatures: [],
          maxDailyTokens: 50,
          usageCount: 0,
          status: 'active',
          createdAt: new Date().toISOString(),
        });
      }
    };

    loadClientInfo();
    window.addEventListener('satset_clients_updated', loadClientInfo);
    return () => window.removeEventListener('satset_clients_updated', loadClientInfo);
  }, [session.code, session.role]);

  const handleCopyAccessCode = () => {
    if (!session?.code) return;
    navigator.clipboard.writeText(session.code);
    setCopiedAccessCode(true);
    setTimeout(() => setCopiedAccessCode(false), 2000);
  };

  const handleToggleCodeReveal = () => {
    if (!showFullCode) {
      setShowFullCode(true);
      setTimeout(() => setShowFullCode(false), 5000);
    } else {
      setShowFullCode(false);
    }
  };

  const clientName =
    session.name || clientData?.name || (session.role === 'admin' ? 'Administrator' : 'Klien Satset');
  const remainingTime = formatRemainingTime(clientData?.expiryDate);

  useEffect(() => {
    setHistoryBadge(getHistoryCount());

    const handleHistUpdate = () => {
      setHistoryBadge(getHistoryCount());
    };

    const handleTabSwitch = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (isWorkspaceToolId(detail)) {
        setActiveTab(detail);
      }
    };

    window.addEventListener('satset_history_updated', handleHistUpdate);
    window.addEventListener('satset_switch_tab', handleTabSwitch);

    return () => {
      window.removeEventListener('satset_history_updated', handleHistUpdate);
      window.removeEventListener('satset_switch_tab', handleTabSwitch);
    };
  }, [isHistoryOpen]);

  useEffect(() => {
    if (!session || session.code === 'GUEST-ACCESS') return;

    const currentToolLabel = getWorkspaceToolLabel(activeTab);
    const presenceId = `pres_${session.code}`;

    const sendPresence = () => {
      reportActiveGenerationStatus(
        presenceId,
        'active',
        `Aktif mengakses tool: ${currentToolLabel} (${clientName})`,
        {
          accessCode: session.code,
          tool: currentToolLabel,
          clientId: session.code,
          category: 'Online Workspace',
        }
      );
    };

    sendPresence();
    const interval = setInterval(sendPresence, 20000);

    return () => {
      clearInterval(interval);
    };
  }, [activeTab, session?.code, clientName]);

  const handleRestoreItem = (item: HistoryItem) => {
    const targetTab = resolveRestoreTabForHistoryItem(item);
    if (!targetTab) return;

    if (targetTab === 'product_view' && (item.data.sourceText || item.data.productId)) {
      setProductViewInitialInput(item.data.sourceText || item.data.productId);
    }
    setActiveTab(targetTab);
  };

  const navItemsTools = WORKSPACE_TOOLS.map((tool) => ({
    ...tool,
    icon: TOOL_ICONS[tool.id],
  }));

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 font-sans flex flex-col md:flex-row antialiased">
      {/* MOBILE TOP BAR */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-30 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-950 flex items-center justify-center text-white font-bold text-xs shadow-xs">
            <Sparkles className="w-4 h-4 text-purple-400" />
          </div>
          <div>
            <span className="text-base font-bold text-slate-900 leading-none block">Satset AI</span>
            <span className="text-[11px] text-slate-400 font-medium leading-none">Creator Pro</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label={isMobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* MOBILE SIDEBAR OVERLAY DRAWER */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 md:hidden"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="w-72 bg-white h-full p-5 flex flex-col justify-between shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-6">
                {/* Brand */}
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#5b50e5] flex items-center justify-center text-white shadow-xs">
                      <Zap className="w-5 h-5 fill-white text-white" />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(false)}
                    aria-label="Tutup menu"
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Navigation Items */}
                <nav className="space-y-5" aria-label="Menu Mobile">
                  <button
                    type="button"
                    onClick={() => {
                      setIsHistoryOpen(true);
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 transition-all text-left cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-slate-500" />
                    <span>Riwayat Generator</span>
                    {historyBadge > 0 && (
                      <span className="ml-auto bg-purple-100 text-[#5b50e5] font-bold text-xs px-2 py-0.5 rounded-full">
                        {historyBadge}
                      </span>
                    )}
                  </button>

                  <div>
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-3.5 mb-2">
                      MENU TOOLS
                    </p>
                    <div className="space-y-1">
                      {navItemsTools.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;
                        return (
                          <button
                            type="button"
                            key={item.id}
                            onClick={() => {
                              setActiveTab(item.id);
                              setIsMobileMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left cursor-pointer ${
                              isActive
                                ? 'bg-[#5b50e5] text-white shadow-xs font-semibold'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </nav>
              </div>

              {/* Bottom Drawer Actions */}
              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-slate-600 hover:text-rose-600 hover:bg-rose-50 text-sm font-medium transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar Sesi</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DESKTOP PERMANENT SIDEBAR */}
      <aside className="hidden md:flex flex-col w-64 bg-white border-r border-slate-200/80 min-h-screen shrink-0 p-5 select-none justify-between">
        <div className="space-y-6">
          {/* Brand Header */}
          <div className="flex items-center px-2 pb-2">
            <div className="w-9 h-9 rounded-xl bg-[#5b50e5] flex items-center justify-center text-white shadow-xs">
              <Zap className="w-5 h-5 fill-white text-white" />
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-6 pt-1" aria-label="Menu Utama">
            {/* Top Single Item: Riwayat */}
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-all text-left cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-slate-500" />
              <span>Riwayat Generator</span>
              {historyBadge > 0 && (
                <span className="ml-auto bg-purple-100 text-[#5b50e5] font-bold text-xs px-2 py-0.5 rounded-full">
                  {historyBadge}
                </span>
              )}
            </button>

            {/* Section: TOOLS */}
            <div>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-3.5 mb-2">
                MENU TOOLS
              </p>
              <div className="space-y-1">
                {navItemsTools.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left cursor-pointer ${
                        isActive
                          ? 'bg-[#5b50e5] text-white shadow-xs font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        </div>

        {/* Bottom Desktop Sidebar Footer (Clean Keluar Button) */}
        <div className="pt-4 border-t border-slate-200/80">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-slate-600 hover:text-rose-600 hover:bg-rose-50/60 text-sm font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar Sesi</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-h-screen overflow-hidden">
        {/* TOP HEADER BAR */}
        <header className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {session.role === 'admin' && onGoToAdmin && (
              <button
                type="button"
                onClick={onGoToAdmin}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-900 font-extrabold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs mr-2"
              >
                <ShieldCheck className="w-4 h-4 text-slate-900" />
                <span>Console Admin</span>
              </button>
            )}

            {/* Header Badge: Clean Pill with Name, Remaining days, copy & reveal */}
            <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">{clientName}</span>
              <span className="text-slate-400">•</span>
              <span className="text-emerald-600 font-semibold">{remainingTime.label}</span>

              {/* Salin Kode Akses Button */}
              <button
                type="button"
                onClick={handleCopyAccessCode}
                aria-label="Salin Kode Akses"
                className="p-0.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer ml-1"
                title="Salin Kode Akses"
              >
                {copiedAccessCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>

              {/* Reveal Toggle Eye Button */}
              <button
                type="button"
                onClick={handleToggleCodeReveal}
                aria-label={showFullCode ? 'Sembunyikan Kode Akses' : 'Tampilkan Kode Akses'}
                className="p-0.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                title={showFullCode ? 'Sembunyikan Kode Akses' : 'Tampilkan Kode Akses'}
              >
                {showFullCode ? <EyeOff className="w-3.5 h-3.5 text-purple-600" /> : <Eye className="w-3.5 h-3.5" />}
              </button>

              {showFullCode && (
                <span className="font-mono text-[11px] bg-slate-200/80 px-1.5 py-0.5 rounded text-slate-800 ml-1">
                  {maskAccessCode(session.code)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="px-3.5 py-1.5 rounded-full bg-[#5b50e5] text-white font-bold text-xs flex items-center gap-1.5 select-none shadow-2xs"
              title={`Role: ${session.role.toUpperCase()}`}
            >
              <span>{session.role === 'admin' ? 'ADMIN' : 'USER'}</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <ChevronDown className="w-3.5 h-3.5 text-white/90" />
            </div>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Keluar dari sesi"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              title="Keluar / Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* PAGE VIEW RENDERER */}
        <main className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto bg-[#f8fafc]">
          <motion.div
            initial={false}
            animate={{ opacity: activeTab === 'tiktok' ? 1 : 0, y: activeTab === 'tiktok' ? 0 : 8 }}
            transition={{ duration: 0.25 }}
            className={activeTab === 'tiktok' ? 'block' : 'hidden'}
          >
            <TikTokDownloader />
          </motion.div>

          <motion.div
            initial={false}
            animate={{ opacity: activeTab === 'trend' ? 1 : 0, y: activeTab === 'trend' ? 0 : 8 }}
            transition={{ duration: 0.25 }}
            className={activeTab === 'trend' ? 'block' : 'hidden'}
          >
            <TrendVideoTool />
          </motion.div>

          <motion.div
            initial={false}
            animate={{ opacity: activeTab === 'product_view' ? 1 : 0, y: activeTab === 'product_view' ? 0 : 8 }}
            transition={{ duration: 0.25 }}
            className={activeTab === 'product_view' ? 'block' : 'hidden'}
          >
            <ProductViewTool initialInput={productViewInitialInput} />
          </motion.div>
        </main>
      </div>

      {/* MODALS */}
      <HistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        onRestoreItem={handleRestoreItem}
      />

      <AntiLimitModal
        isOpen={isAntiLimitOpen}
        onClose={() => setIsAntiLimitOpen(false)}
      />
    </div>
  );
}
