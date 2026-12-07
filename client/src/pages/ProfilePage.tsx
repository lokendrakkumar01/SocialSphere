import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Grid, Image as ImageIcon, Heart, Bookmark, AlertCircle } from 'lucide-react';
import { api } from '../api/client';
import { User, Post } from '../types';
import { useAuth } from '../context/AuthContext';
import { ProfileHeader } from '../components/profile/ProfileHeader';
import { PostCard } from '../components/feed/PostCard';
import { PostCardSkeleton } from '../components/common/Skeleton';

export const ProfilePage: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'posts' | 'media' | 'likes' | 'saved'>('posts');

  const isOwnProfileRoute = !!currentUser && (!username || username === 'me' || username.toLowerCase() === currentUser.username.toLowerCase());
  const resolvedUsername = isOwnProfileRoute ? currentUser.username : username;

  // 1. Fetch User Profile
  const {
    data: profileUser,
    isLoading: isProfileLoading,
    isError: isProfileError,
    error: profileError,
    refetch: refetchProfile,
  } = useQuery<User>({
    queryKey: ['profile', resolvedUsername],
    queryFn: async () => {
      // The authenticated user's profile is already returned by login /auth/me.
      // Avoid a second username lookup that can fail during a cold DB deploy.
      if (isOwnProfileRoute && currentUser) return currentUser;
      const res = await api.get(`/users/profile/${resolvedUsername}`);
      return res.data.data;
    },
    enabled: !!resolvedUsername,
    retry: (failureCount, error) => {
      if (isAxiosError(error) && error.response && error.response.status < 500) return false;
      return failureCount < 2;
    },
    initialData: isOwnProfileRoute ? currentUser : undefined,
    staleTime: isOwnProfileRoute ? 60_000 : 15_000,
  });

  const isSelf = currentUser?._id === profileUser?._id;

  // 2. Fetch User's Posts / Likes / Saved based on activeTab
  const { data: posts = [], isLoading: isPostsLoading, isError: isPostsError, refetch: refetchPosts } = useQuery<Post[]>({
    queryKey: ['profile-posts', profileUser?._id, activeTab],
    queryFn: async () => {
      if (!profileUser?._id) return [];

      let endpoint = `/users/${profileUser._id}/posts`;
      if (activeTab === 'likes') endpoint = `/users/${profileUser._id}/likes`;
      if (activeTab === 'saved') endpoint = `/users/saved`;

      const res = await api.get(endpoint);
      return res.data.data;
    },
    enabled: !!profileUser?._id,
  });

  if (isProfileLoading) {
    return (
      <div className="py-20 text-center text-xs text-slate-400">
        Loading profile...
      </div>
    );
  }

  if (!profileUser) {
    const status = isAxiosError(profileError) ? profileError.response?.status : undefined;
    const title = status === 404
      ? 'User Not Found'
      : status === 403
        ? 'This profile is unavailable'
        : isProfileError
          ? 'Could not load profile'
          : 'User Not Found';
    const message = status === 404
      ? `@${resolvedUsername} may not exist or may have been removed.`
      : status === 403
        ? 'This user has restricted access to their profile.'
        : isProfileError
          ? 'The profile service could not be reached. Check your connection and try again.'
          : `The user "@${resolvedUsername}" may not exist.`;

    return (
      <div className="p-12 text-center bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {title}
        </h3>
        <p className="text-xs text-slate-400">
          {message}
        </p>
        {isProfileError && <button onClick={() => refetchProfile()} className="text-xs font-semibold text-brand-500 hover:underline">Try Again</button>}
        <button onClick={() => navigate('/explore')} className="ml-3 text-xs font-semibold text-slate-500 hover:underline">Back to Explore</button>
      </div>
    );
  }

  const displayedPosts =
    activeTab === 'media'
      ? posts.filter((p) => p.media && p.media.length > 0)
      : posts;

  return (
    <div>
      <ProfileHeader
        profileUser={profileUser}
        onProfileUpdated={(updated) => {
          queryClient.setQueryData(['profile', resolvedUsername], updated);
        }}
      />

      {/* Tabs */}
      <div className="flex border-b border-slate-200/80 dark:border-slate-800/80 mb-4">
        <button
          onClick={() => setActiveTab('posts')}
          className={`flex-1 py-3 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border-b-2 ${
            activeTab === 'posts'
              ? 'border-brand-500 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
          }`}
        >
          <Grid className="w-4 h-4" /> Posts ({profileUser.postsCount})
        </button>

        <button
          onClick={() => setActiveTab('media')}
          className={`flex-1 py-3 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border-b-2 ${
            activeTab === 'media'
              ? 'border-brand-500 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
          }`}
        >
          <ImageIcon className="w-4 h-4" /> Media
        </button>

        <button
          onClick={() => setActiveTab('likes')}
          className={`flex-1 py-3 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border-b-2 ${
            activeTab === 'likes'
              ? 'border-brand-500 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
          }`}
        >
          <Heart className="w-4 h-4" /> Likes
        </button>

        {isSelf && (
          <button
            onClick={() => setActiveTab('saved')}
            className={`flex-1 py-3 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border-b-2 ${
              activeTab === 'saved'
                ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-4 h-4" /> Saved
          </button>
        )}
      </div>

      {/* Posts Grid / List */}
      <div className="space-y-4">
        {isPostsLoading ? (
          <>
            <PostCardSkeleton />
            <PostCardSkeleton />
          </>
        ) : isPostsError ? (
          <div className="py-12 text-center text-slate-400 text-xs space-y-2">
            <p>Could not load {activeTab}.</p>
            <button onClick={() => refetchPosts()} className="font-semibold text-brand-500 hover:underline">Try Again</button>
          </div>
        ) : displayedPosts.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            No {activeTab} to show yet.
          </div>
        ) : (
          displayedPosts.map((post) => (
            <PostCard
              key={post._id}
              post={post}
              onPostDeleted={() => {
                queryClient.invalidateQueries({
                  queryKey: ['profile-posts', profileUser._id],
                });
                queryClient.invalidateQueries({
                  queryKey: ['profile', resolvedUsername],
                });
              }}
            />
          ))
        )}
      </div>
    </div>
  );
};
