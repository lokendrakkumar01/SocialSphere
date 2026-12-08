import React, { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Heart, MessageCircle, Share2, Volume2, VolumeX } from 'lucide-react';
import { Post } from '../../types';
import { Avatar } from '../common/Avatar';
import { api } from '../../api/client';
import { PostDetailModal } from '../feed/PostDetailModal';

interface ShortVideoFeedProps {
  posts: Post[];
}

interface ReelVideoPlayerProps {
  postId: string;
  src: string;
  isActive: boolean;
}

// Keep mute state inside each reel so toggling one card cannot alter another.
const ReelVideoPlayer: React.FC<ReelVideoPlayerProps> = ({ postId, src, isActive }) => {
  const [isMuted, setIsMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !isActive || isMuted;
    if (isActive) video.play().catch(() => undefined);
    else video.pause();
  }, [isActive, isMuted]);

  const toggleSound = () => {
    const video = videoRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (video && isActive) {
      video.muted = nextMuted;
      if (!nextMuted) video.play().catch(() => setIsMuted(true));
    }
  };

  return (
    <>
      <video
        ref={videoRef}
        src={src}
        loop
        autoPlay={isActive}
        muted={!isActive || isMuted}
        playsInline
        preload={isActive ? 'auto' : 'metadata'}
        className="w-full h-full object-cover"
        data-reel-video={postId}
      />
      <button
        onClick={toggleSound}
        aria-label={isMuted ? 'Enable sound for this video' : 'Mute this video'}
        aria-pressed={!isMuted}
        className="absolute top-4 right-4 p-2.5 bg-black/50 hover:bg-black/70 text-white rounded-full backdrop-blur-md transition-colors z-20"
      >
        {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>
    </>
  );
};

export const ShortVideoFeed: React.FC<ShortVideoFeedProps> = ({ posts }) => {
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [likedPosts, setLikedPosts] = useState<Record<string, boolean>>({});
  const [likesCounts, setLikesCounts] = useState<Record<string, number>>({});
  const [activeModalPostId, setActiveModalPostId] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState('');
  const cardRefs = useRef(new Map<string, HTMLDivElement>());

  // Filter video posts
  const videoPosts = posts.filter(
    (p) => p.media && p.media.some((m) => m.type === 'video')
  );

  // Only play the reel that is mostly visible. This avoids every feed video
  // playing at once and ensures audio from one reel never leaks into another.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setActivePostId(videoPosts[0]?._id ?? null);
      return;
    }

    const observer = new IntersectionObserver(() => {
      const mostVisible = [...cardRefs.current.entries()]
        .map(([postId, card]) => {
          const rect = card.getBoundingClientRect();
          const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
          return { postId, ratio: visibleHeight / Math.max(rect.height, 1) };
        })
        .filter((item) => item.ratio >= 0.6)
        .sort((a, b) => b.ratio - a.ratio)[0];
      setActivePostId(mostVisible?.postId ?? null);
    }, { threshold: [0, 0.25, 0.6, 0.8, 1] });

    videoPosts.forEach((post) => {
      const card = cardRefs.current.get(post._id);
      if (card) observer.observe(card);
    });
    return () => observer.disconnect();
  }, [posts]);

  const handleLikeToggle = async (post: Post) => {
    const isLiked = likedPosts[post._id] ?? !!post.isLiked;
    const currentCount = likesCounts[post._id] ?? post.likesCount;

    setLikedPosts((prev) => ({ ...prev, [post._id]: !isLiked }));
    setLikesCounts((prev) => ({
      ...prev,
      [post._id]: isLiked ? Math.max(0, currentCount - 1) : currentCount + 1,
    }));

    try {
      await api.post(`/posts/${post._id}/like`);
    } catch {
      setLikedPosts((prev) => ({ ...prev, [post._id]: isLiked }));
      setLikesCounts((prev) => ({ ...prev, [post._id]: currentCount }));
    }
  };

  const handleShare = async (post: Post) => {
    const shareUrl = new URL(`/posts/${post._id}`, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Video by ${post.author.displayName}`,
          text: post.content || `Watch ${post.author.displayName}'s video on SocialSphere`,
          url: shareUrl,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard is unavailable');
      await navigator.clipboard.writeText(shareUrl);
      setShareNotice('Reel link copied');
    } catch {
      window.prompt('Copy this Reel link', shareUrl);
      setShareNotice('Share link opened for copying');
    }
    window.setTimeout(() => setShareNotice(''), 2500);
  };

  if (videoPosts.length === 0) {
    return (
      <div className="py-20 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          No short videos uploaded yet!
        </p>
        <p className="text-xs text-slate-400">
          Post an MP4 video or story to see it featured in Reels.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-8 py-2">
      {videoPosts.map((post) => {
        const videoMedia = post.media.find((m) => m.type === 'video');
        if (!videoMedia) return null;

        const isLiked = likedPosts[post._id] ?? !!post.isLiked;
        const currentLikes = likesCounts[post._id] ?? post.likesCount;

        return (
          <div
            key={post._id}
            ref={(node) => {
              if (node) cardRefs.current.set(post._id, node);
              else cardRefs.current.delete(post._id);
            }}
            data-post-id={post._id}
            className="relative w-full max-w-sm h-[75vh] max-h-[680px] bg-black rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center group"
          >
            <ReelVideoPlayer postId={post._id} src={videoMedia.url} isActive={activePostId === post._id} />

            {/* Right Action Bar */}
            <div className="absolute right-3 bottom-16 flex flex-col items-center gap-5 z-20 text-white">
              {/* Creator Avatar */}
              <NavLink to={`/profile/${post.author.username}`} className="relative">
                <Avatar
                  src={post.author.avatar}
                  alt={post.author.displayName}
                  size="md"
                  isVerified={post.author.isVerified}
                />
              </NavLink>

              {/* Like */}
              <button
                onClick={() => handleLikeToggle(post)}
                className="flex flex-col items-center gap-1 group/btn"
              >
                <div
                  className={`p-3 rounded-full backdrop-blur-md transition-all active:scale-125 ${
                    isLiked
                      ? 'bg-rose-500/80 text-white'
                      : 'bg-black/40 hover:bg-black/60 text-white'
                  }`}
                >
                  <Heart className={`w-6 h-6 ${isLiked ? 'fill-white' : ''}`} />
                </div>
                <span className="text-[11px] font-bold drop-shadow">{currentLikes}</span>
              </button>

              {/* Comment */}
              <button
                onClick={() => setActiveModalPostId(post._id)}
                className="flex flex-col items-center gap-1"
              >
                <div className="p-3 bg-black/40 hover:bg-black/60 text-white rounded-full backdrop-blur-md transition-colors">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold drop-shadow">{post.commentsCount}</span>
              </button>

              {/* Share */}
              <button
                onClick={() => void handleShare(post)}
                aria-label={`Share ${post.author.displayName}'s Reel`}
                className="flex flex-col items-center gap-1"
              >
                <div className="p-3 bg-black/40 hover:bg-black/60 text-white rounded-full backdrop-blur-md transition-colors">
                  <Share2 className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-bold drop-shadow">{post.sharesCount || 0}</span>
              </button>
              {shareNotice && <span role="status" className="absolute right-0 top-[-2.5rem] whitespace-nowrap rounded-lg bg-black/80 px-2.5 py-1.5 text-[10px] text-white">{shareNotice}</span>}
            </div>

            {/* Bottom Caption Overlay */}
            <div className="absolute bottom-0 left-0 right-16 p-5 bg-gradient-to-t from-black/90 via-black/40 to-transparent z-10 text-white space-y-1.5">
              <NavLink
                to={`/profile/${post.author.username}`}
                className="text-sm font-bold hover:underline flex items-center gap-1.5 drop-shadow"
              >
                <span>{post.author.displayName}</span>
                <span className="text-xs text-white/70 font-normal">@{post.author.username}</span>
              </NavLink>

              <p className="text-xs text-white/90 drop-shadow line-clamp-2 leading-relaxed">
                {post.content}
              </p>
            </div>
          </div>
        );
      })}

      {/* Comment modal */}
      {activeModalPostId && (
        <PostDetailModal
          postId={activeModalPostId}
          isOpen={!!activeModalPostId}
          onClose={() => setActiveModalPostId(null)}
        />
      )}
    </div>
  );
};
