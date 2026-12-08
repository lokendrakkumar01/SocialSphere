import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PostDetailModal } from '../components/feed/PostDetailModal';

export const SharedPostPage: React.FC = () => {
  const { postId } = useParams<{ postId: string }>();
  const navigate = useNavigate();

  if (!postId) return null;

  return (
    <PostDetailModal
      postId={postId}
      isOpen
      onClose={() => navigate('/reels', { replace: true })}
    />
  );
};
