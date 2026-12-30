import React, { useState } from "react";
import {
  Home,
  FileText,
  Mic,
  Network,
  Sparkles,
  Monitor,
  Link2,
  Settings,
  User,
  Search,
  Plus,
  MoreHorizontal,
  LogOut,
  X,
} from "lucide-react";
import type { AuthUser, FolderItem, NoteRecord, SidebarView } from "../types";
import { FolderGlyph, NotuleninMark } from "./AppIcons";
import { UserAvatar } from "./UserAvatar";

interface SidebarProps {
  user: AuthUser;
  avatarUrl?: string | null;
  activeView: SidebarView;
  onSelectView: (view: SidebarView) => void;
  onNewRecording: () => void;
  onOpenSearch: () => void;
  folders: FolderItem[];
  onAddFolder: (name: string) => void;
  notes: NoteRecord[];
  isRecordingLive?: boolean;
  onLogout: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  avatarUrl,
  activeView,
  onSelectView,
  onNewRecording,
  onOpenSearch,
  folders,
  onAddFolder,
  notes,
  isRecordingLive = false,
  onLogout,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const initials =
    user.displayName
      .split(/\s+/)
      .map((p) => p[0] || "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || user.username.slice(0, 2).toUpperCase();

  const handleSelect = (view: SidebarView) => {
    onSelectView(view);
    onCloseMobile?.();
  };

  const handleSubmitFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (trimmed) {
      onAddFolder(trimmed);
      setNewFolderName("");
      setAddingFolder(false);
    }
  };

  const navItems: {
    id: SidebarView;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    { id: "home", label: "Home", icon: <Home className="w-[16px] h-[16px]" strokeWidth={1.8} /> },
    { id: "notes", label: "Notes", icon: <FileText className="w-[16px] h-[16px]" strokeWidth={1.8} />, count: notes.length },
    { id: "recordings", label: "Recordings", icon: <Mic className="w-[16px] h-[16px]" strokeWidth={1.8} />, count: notes.filter((n) => n.hasAudio).length },
    { id: "graph", label: "Connections", icon: <Network className="w-[16px] h-[16px]" strokeWidth={1.8} /> },
    { id: "styles", label: "Styles", icon: <Sparkles className="w-[16px] h-[16px]" strokeWidth={1.8} /> },
    { id: "devices", label: "Devices", icon: <Monitor className="w-[16px] h-[16px]" strokeWidth={1.8} /> },
    { id: "integrations", label: "Languages", icon: <Link2 className="w-[16px] h-[16px]" strokeWidth={1.8} /> },
    { id: "settings", label: "Settings", icon: <Settings className="w-[16px] h-[16px]" strokeWidth={1.8} /> },
  ];

  const innerContent = (
    <aside className="fluent-sidebar w-[240px] h-full flex flex-col p-4 shrink-0 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-1 mb-4">
        <button
          type="button"
          onClick={() => handleSelect("home")}
          className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7E74EE]/30 rounded-xl cursor-pointer"
        >
          <NotuleninMark className="w-[30px] h-[30px]" />
          <span className="text-[15.5px] font-semibold tracking-[-0.02em] text-[#242424]">
            Notulenin
          </span>
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSearch}
            title="Search (⌘K)"
            className="w-8 h-8 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Search className="w-[14px] h-[14px]" strokeWidth={2} />
          </button>
          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="w-8 h-8 rounded-full bg-[#F0EFFD] text-[#4F46BA] flex items-center justify-center lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary New Recording pill button (turns red when actively recording) */}
      <button
        type="button"
        onClick={() => {
          onNewRecording();
          onCloseMobile?.();
        }}
        className={`w-full h-[46px] rounded-full text-white px-4 flex items-center justify-between active:scale-[0.985] transition-all duration-150 mb-5 cursor-pointer ${
          isRecordingLive
            ? "bg-[#DC4C42] hover:bg-[#C93E35] shadow-[0_8px_22px_rgba(220,76,66,0.34)]"
            : "fluent-btn-primary"
        }`}
      >
        <span className="flex items-center gap-2.5 text-[13.5px] font-medium whitespace-nowrap">
          {isRecordingLive ? (
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
          ) : (
            <Mic className="w-[15px] h-[15px]" strokeWidth={2} />
          )}
          {isRecordingLive ? "Recording..." : "New recording"}
        </span>
        <span className="bg-white/15 text-white/85 text-[10.5px] font-medium px-2 py-0.5 rounded-[7px] leading-none">
          fn
        </span>
      </button>

      {/* Primary navigation */}
      <nav className="flex flex-col gap-0.5">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full h-[36px] px-3 rounded-[11px] flex items-center justify-between text-[13.5px] transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#E4E2FC] text-[#4F46BA] font-semibold"
                  : "text-[#55536A] hover:bg-[#F0EFFD] hover:text-[#4F46BA] font-medium"
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <span className={isActive ? "text-[#4F46BA]" : "text-[#7A7792]"}>
                  {item.icon}
                </span>
                {item.label}
              </span>
              {typeof item.count === "number" && (
                <span className={`text-[11.5px] tabular-nums font-medium ${isActive ? "text-[#4F46BA]/80" : "text-[#8A889B]"}`}>
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Folders section */}
      <div className="mt-5 px-3 flex items-center justify-between mb-1.5">
        <span className="text-[11.5px] font-medium text-[#8A889B]">Folders</span>
        <button
          type="button"
          onClick={() => setAddingFolder((v) => !v)}
          title="Add folder"
          className="w-5 h-5 rounded-md hover:bg-[#E4E2FC] text-[#7A7792] hover:text-[#4F46BA] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2} />
        </button>
      </div>

      {addingFolder && (
        <form onSubmit={handleSubmitFolder} className="px-1 mb-2">
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name..."
            className="w-full h-8 px-2.5 rounded-[9px] bg-[#F7F6FE] border border-[#7E74EE]/20 text-[12.5px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/30"
            onKeyDown={(e) => {
              if (e.key === "Escape") setAddingFolder(false);
            }}
          />
        </form>
      )}

      <div className="flex flex-col gap-0.5 flex-1 overflow-y-auto min-h-0">
        {folders.map((folder) => {
          const viewId: SidebarView = `folder:${folder.id}`;
          const isActive = activeView === viewId;
          const folderNotesCount = notes.filter((n) => n.folderId === folder.id).length;
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => handleSelect(viewId)}
              className={`w-full h-[36px] px-3 rounded-[11px] flex items-center justify-between text-[13.5px] transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#E4E2FC] text-[#4F46BA] font-semibold"
                  : "text-[#55536A] hover:bg-[#F0EFFD] hover:text-[#4F46BA] font-medium"
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <FolderGlyph icon={folder.icon} size={18} />
                <span className="truncate">{folder.name}</span>
              </span>
              <span className={`text-[11.5px] tabular-nums font-medium shrink-0 ${isActive ? "text-[#4F46BA]/80" : "text-[#8A889B]"}`}>
                {folderNotesCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom pinned user account section (Daily goal removed) */}
      <div className="pt-3 mt-auto border-t border-[#7E74EE]/12">
        <div className="relative flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => handleSelect("account")}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity cursor-pointer"
          >
            <UserAvatar
              displayName={user.displayName}
              username={user.username}
              avatarUrl={avatarUrl}
              sizeClass="w-8 h-8"
              textClass="text-[11.5px]"
              shadowClass="shadow-[0_3px_10px_rgba(94,84,214,0.28)]"
            />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#242424] leading-tight truncate">
                {user.displayName}
              </div>
              <div className="text-[11px] text-[#7F7C94] leading-tight mt-0.5 truncate">
                @{user.username}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            className="w-7 h-7 rounded-full hover:bg-[#E4E2FC] text-[#7A7792] hover:text-[#4F46BA] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Account menu"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {profileMenuOpen && (
            <div className="absolute bottom-11 right-0 w-44 soft-card rounded-[14px] p-1.5 z-40">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  handleSelect("account");
                }}
                className="w-full text-left px-3 py-2 rounded-[9px] text-[12.5px] text-[#424242] hover:bg-[#F0EFFD] hover:text-[#4F46BA] flex items-center gap-2 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-[#7A7792]" />
                Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  handleSelect("settings");
                }}
                className="w-full text-left px-3 py-2 rounded-[9px] text-[12.5px] text-[#424242] hover:bg-[#F0EFFD] hover:text-[#4F46BA] flex items-center gap-2 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#7A7792]" />
                Settings
              </button>
              <div className="h-px bg-[#7E74EE]/12 my-1" />
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onLogout();
                }}
                className="w-full text-left px-3 py-2 rounded-[9px] text-[12.5px] text-[#C42B3E] hover:bg-[#FDECEE] flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{innerContent}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{innerContent}</div>
        </div>
      )}
    </>
  );
};
