"use client";

import React, { useEffect, useState } from "react";
import {
  Download,
  FolderPlus,
  ListMusic,
  Play,
  Plus,
  Trash2,
  Check,
  ChevronRight,
  ArrowLeft,
} from "lucide-react";
import { EpisodeRecord } from "@/lib/types";
import { formatDurationSec } from "@/lib/time";

export interface CustomPlaylist {
  id: string;
  name: string;
  episodeIds: string[];
}

const PLAYLISTS_STORAGE_KEY = "depthcasts:playlists-v1";

interface PlaylistsViewProps {
  episodes: EpisodeRecord[];
  onPlayEpisode: (episode: EpisodeRecord) => void;
  onAddToQueue: (episode: EpisodeRecord) => void;
}

export function PlaylistsView({
  episodes,
  onPlayEpisode,
  onAddToQueue,
}: PlaylistsViewProps) {
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>("downloaded");
  const [newName, setNewName] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PLAYLISTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomPlaylist[];
        if (Array.isArray(parsed)) setPlaylists(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  const persistPlaylists = (next: CustomPlaylist[]) => {
    setPlaylists(next);
    try {
      localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Built-in smart playlist: all downloaded / transcribed-ready episodes
  const downloadedEpisodes = episodes.filter(
    (e) => e.segments.length > 0 || e.transcriptStatus === "ready"
  );

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created: CustomPlaylist = {
      id: `pl-${Date.now()}`,
      name: trimmed,
      episodeIds: [],
    };
    persistPlaylists([...playlists, created]);
    setNewName("");
    setSelectedPlaylistId(created.id);
  };

  const handleDeletePlaylist = (id: string) => {
    const next = playlists.filter((p) => p.id !== id);
    persistPlaylists(next);
    if (selectedPlaylistId === id) setSelectedPlaylistId("downloaded");
  };

  const toggleEpisodeInPlaylist = (playlistId: string, episodeId: string) => {
    const next = playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      const exists = pl.episodeIds.includes(episodeId);
      return {
        ...pl,
        episodeIds: exists
          ? pl.episodeIds.filter((id) => id !== episodeId)
          : [...pl.episodeIds, episodeId],
      };
    });
    persistPlaylists(next);
  };

  const activeCustom = playlists.find((p) => p.id === selectedPlaylistId) || null;
  const activeEpisodes =
    selectedPlaylistId === "downloaded"
      ? downloadedEpisodes
      : activeCustom
        ? activeCustom.episodeIds
            .map((id) => episodes.find((e) => e.id === id))
            .filter((e): e is EpisodeRecord => Boolean(e))
        : [];

  return (
    <div className="space-y-5 pb-40">
      {/* Playlist Picker Header + New Playlist */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ListMusic className="h-4 w-4 text-indigo-400" />
            <span>Playlists</span>
          </div>
          <form onSubmit={handleCreatePlaylist} className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New playlist name…"
              className="w-40 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none sm:w-52"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              title="Create playlist"
              aria-label="Create playlist"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500 text-white transition hover:bg-indigo-400 disabled:opacity-40"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
          </form>
        </div>

        {/* Playlist Tiles */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
          {/* Built-in Downloaded Smart Playlist */}
          <button
            type="button"
            onClick={() => setSelectedPlaylistId("downloaded")}
            className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
              selectedPlaylistId === "downloaded"
                ? "border-emerald-400/60 bg-emerald-500/15"
                : "border-white/10 bg-black/30 hover:border-white/20"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <Download className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Downloaded</p>
                <p className="text-[11px] text-slate-400">
                  {downloadedEpisodes.length} ready episodes
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-500" />
          </button>

          {/* User Custom Playlists */}
          {playlists.map((pl) => (
            <div
              key={pl.id}
              className={`flex items-center justify-between rounded-xl border p-3 transition ${
                selectedPlaylistId === pl.id
                  ? "border-indigo-400/60 bg-indigo-500/15"
                  : "border-white/10 bg-black/30 hover:border-white/20"
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedPlaylistId(pl.id)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                  <ListMusic className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{pl.name}</p>
                  <p className="text-[11px] text-slate-400">{pl.episodeIds.length} episodes</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleDeletePlaylist(pl.id)}
                title={`Delete ${pl.name}`}
                aria-label={`Delete ${pl.name}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Active Playlist Episodes */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {activeCustom && (
              <button
                type="button"
                onClick={() => setSelectedPlaylistId("downloaded")}
                title="Back to Downloaded"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            <h2 className="text-sm font-semibold text-white">
              {selectedPlaylistId === "downloaded" ? "Downloaded" : activeCustom?.name}
            </h2>
          </div>
          {activeEpisodes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                activeEpisodes.forEach((ep) => onAddToQueue(ep));
                onPlayEpisode(activeEpisodes[0]);
              }}
              title="Play all in Up Next"
              aria-label="Play all in Up Next"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500 text-white hover:bg-indigo-400"
            >
              <Play className="h-4 w-4 fill-current" />
            </button>
          )}
        </div>

        <div className="mt-3 space-y-2">
          {activeEpisodes.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              {selectedPlaylistId === "downloaded"
                ? "No transcribed episodes downloaded yet."
                : "No episodes in this playlist yet — add some below."}
            </p>
          ) : (
            activeEpisodes.map((ep) => (
              <div
                key={ep.id}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/30 p-2.5"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ep.artworkUrl || "/icons/icon-192.png"}
                  alt={ep.podcastTitle}
                  className="h-12 w-12 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-indigo-300">
                    {ep.podcastTitle}
                  </p>
                  <p className="truncate text-xs font-semibold text-white">{ep.title}</p>
                  <p className="text-[10px] text-slate-400">
                    {ep.segments.length} segments
                    {ep.durationSec ? ` · ${formatDurationSec(ep.durationSec)}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPlayEpisode(ep)}
                    title="Play episode"
                    aria-label={`Play ${ep.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-indigo-500"
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToQueue(ep)}
                    title="Add to Up Next"
                    aria-label={`Add ${ep.title} to Up Next`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-200 transition hover:bg-indigo-500/30"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  {activeCustom && (
                    <button
                      type="button"
                      onClick={() => toggleEpisodeInPlaylist(activeCustom.id, ep.id)}
                      title="Remove from playlist"
                      aria-label={`Remove ${ep.title} from playlist`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 text-rose-200 transition hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Add episodes to selected custom playlist */}
        {activeCustom && episodes.length > 0 && (
          <div className="mt-5 border-t border-white/10 pt-4">
            <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Add Episodes to {activeCustom.name}
            </p>
            <div className="space-y-1.5">
              {episodes.slice(0, 12).map((ep) => {
                const included = activeCustom.episodeIds.includes(ep.id);
                return (
                  <div
                    key={ep.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-black/20 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-slate-200">{ep.title}</p>
                      <p className="truncate text-[10px] text-slate-500">{ep.podcastTitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleEpisodeInPlaylist(activeCustom.id, ep.id)}
                      title={included ? "Added" : "Add to playlist"}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                        included
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-white/10 text-slate-300 hover:bg-indigo-500 hover:text-white"
                      }`}
                    >
                      {included ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
