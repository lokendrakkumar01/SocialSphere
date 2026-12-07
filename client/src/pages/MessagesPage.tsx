import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Users, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { Conversation, User } from '../types';
import { ConversationList } from '../components/messages/ConversationList';
import { ChatWindow } from '../components/messages/ChatWindow';
import { Modal } from '../components/common/Modal';
import { Avatar } from '../components/common/Avatar';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';

export const MessagesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedConvId = searchParams.get('conversationId');

  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [debouncedUserSearchTerm, setDebouncedUserSearchTerm] = useState('');
  const [isGroupMode, setIsGroupMode] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newChatError, setNewChatError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { socket } = useSocket();
  const { user } = useAuth();
  const handledMessageIds = useRef(new Set<string>());

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedUserSearchTerm(userSearchTerm.trim()), 250);
    return () => clearTimeout(timer);
  }, [userSearchTerm]);

  const { data: conversations = [], dataUpdatedAt } = useQuery<Conversation[]>({
    queryKey: ['conversations'],
    queryFn: async () => {
      const res = await api.get('/messages/conversations');
      return res.data.data;
    },
    initialData: () => {
      if (!user?._id) return undefined;
      try {
        const cached = sessionStorage.getItem(`socialsphere_conversations_${user._id}`);
        return cached ? JSON.parse(cached).data as Conversation[] : undefined;
      } catch {
        return undefined;
      }
    },
    initialDataUpdatedAt: () => {
      if (!user?._id) return undefined;
      try {
        const cached = sessionStorage.getItem(`socialsphere_conversations_${user._id}`);
        return cached ? JSON.parse(cached).updatedAt as number : undefined;
      } catch {
        return undefined;
      }
    },
  });

  useEffect(() => {
    if (!user?._id) return;
    try {
      sessionStorage.setItem(`socialsphere_conversations_${user._id}`, JSON.stringify({ data: conversations, updatedAt: dataUpdatedAt }));
    } catch {
      // Keep messaging functional when session storage is unavailable.
    }
  }, [conversations, dataUpdatedAt, user?._id]);

  useEffect(() => {
    if (!socket) return;
    const applyIncomingMessage = (conversationId: string, message: any) => {
      if (!message?._id || handledMessageIds.current.has(message._id)) return;
      handledMessageIds.current.add(message._id);
      if (handledMessageIds.current.size > 500) {
        handledMessageIds.current = new Set([...handledMessageIds.current].slice(-250));
      }
      let found = false;
      queryClient.setQueryData<Conversation[]>(['conversations'], (previous = []) => previous.map((conversation) => {
        if (conversation._id !== conversationId) return conversation;
        found = true;
        const isIncoming = message.sender?._id !== user?._id;
        return {
          ...conversation,
          lastMessage: message,
          updatedAt: message.createdAt || new Date().toISOString(),
          unreadCount: Math.max(0, (conversation.unreadCount || 0) + (isIncoming ? 1 : 0)),
        };
      }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      if (!found) void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    };
    const onRoomMessage = (message: any) => applyIncomingMessage(String(message.conversation), message);
    const onNotification = ({ conversationId, message }: { conversationId: string; message: any }) => applyIncomingMessage(conversationId, message);
    const onRead = ({ conversationId, userId: readerId }: { conversationId: string; userId: string }) => {
      if (readerId !== user?._id) return;
      queryClient.setQueryData<Conversation[]>(['conversations'], (previous = []) => previous.map((item) => item._id === conversationId ? { ...item, unreadCount: 0 } : item));
    };
    socket.on('new_message', onRoomMessage);
    socket.on('new_message_notification', onNotification);
    socket.on('messages_marked_read', onRead);
    return () => {
      socket.off('new_message', onRoomMessage);
      socket.off('new_message_notification', onNotification);
      socket.off('messages_marked_read', onRead);
    };
  }, [socket, queryClient, user?._id]);

  const { data: searchedUsers = [] } = useQuery<User[]>({
    queryKey: ['search-users-dm', debouncedUserSearchTerm],
    enabled: isNewChatOpen,
    staleTime: 60_000,
    queryFn: async () => {
      if (!debouncedUserSearchTerm) {
        const res = await api.get('/search/suggested');
        return res.data.data;
      }
      const res = await api.get(`/search?q=${encodeURIComponent(debouncedUserSearchTerm)}`);
      return res.data.data.users;
    },
  });

  const activeConversation = conversations.find((c) => c._id === selectedConvId);

  const handleStartChatWithUser = async (targetUser: User) => {
    try {
      const res = await api.post('/messages/conversations', {
        participantId: targetUser._id,
      });
      if (res.data.success) {
        await queryClient.cancelQueries({ queryKey: ['conversations'] });
        setIsNewChatOpen(false);
        const conversation = {
          ...res.data.data,
          otherParticipant: res.data.data.participants?.find((p: User) => p._id !== user?._id),
        } as Conversation;
        queryClient.setQueryData<Conversation[]>(['conversations'], (previous = []) => [
          conversation,
          ...previous.filter((item) => item._id !== conversation._id),
        ]);
        setSearchParams({ conversationId: res.data.data._id });
      }
    } catch (err) {
      console.error('Failed to create conversation:', err);
      setNewChatError('Could not start this conversation. Please try again.');
    }
  };

  const toggleGroupMember = (memberId: string) => {
    setSelectedGroupMembers((previous) => previous.includes(memberId)
      ? previous.filter((id) => id !== memberId)
      : [...previous, memberId]);
    setNewChatError(null);
  };

  const handleCreateGroup = async () => {
    if (!user || !groupName.trim() || selectedGroupMembers.length < 2) return;
    setIsCreatingGroup(true);
    setNewChatError(null);
    try {
      const res = await api.post('/messages/groups', {
        name: groupName.trim(),
        participantIds: selectedGroupMembers,
      });
      await queryClient.cancelQueries({ queryKey: ['conversations'] });
      const conversation = { ...res.data.data, isGroup: true } as Conversation;
      queryClient.setQueryData<Conversation[]>(['conversations'], (previous = []) => [conversation, ...previous]);
      setIsNewChatOpen(false);
      setIsGroupMode(false);
      setGroupName('');
      setSelectedGroupMembers([]);
      setSearchParams({ conversationId: conversation._id });
    } catch (error: any) {
      setNewChatError(error.response?.data?.message || 'Could not create the group. Please try again.');
    } finally {
      setIsCreatingGroup(false);
    }
  };

  return (
    <div className="h-[calc(100dvh-8rem)] md:h-[calc(100dvh-4rem)] min-h-0 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800/80 rounded-none sm:rounded-3xl overflow-hidden shadow-sm flex -mx-4 -mt-4 sm:-mx-6 sm:-mt-6">
      {/* Sidebar: Visible on desktop or when no conversation is selected on mobile */}
      <div
          className={`${
          selectedConvId ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 flex-shrink-0 h-full`}
      >
        <ConversationList
          conversations={conversations}
          activeConversationId={selectedConvId}
          onSelectConversation={(id) => setSearchParams({ conversationId: id })}
          onOpenNewChat={() => setIsNewChatOpen(true)}
        />
      </div>

      {/* Chat Area */}
      <div
        className={`${
          selectedConvId ? 'flex' : 'hidden md:flex'
        } flex-1 h-full flex-col`}
      >
        {activeConversation ? (
          <ChatWindow
            conversation={activeConversation}
            onBack={() => setSearchParams({})}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-16 h-16 rounded-3xl bg-brand-50 dark:bg-brand-950/50 text-brand-500 flex items-center justify-center">
              <MessageSquare className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                Your Direct Messages
              </h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Send private messages, share photos, and connect in real-time.
              </p>
            </div>
            <button
              onClick={() => setIsNewChatOpen(true)}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              Start a Conversation
            </button>
          </div>
        )}
      </div>

      {/* New Message Dialog */}
      {isNewChatOpen && (
        <Modal
          isOpen={isNewChatOpen}
          onClose={() => setIsNewChatOpen(false)}
          title={isGroupMode ? 'Create a Group Chat' : 'New Message'}
          maxWidth="sm"
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button type="button" onClick={() => setIsGroupMode(false)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${!isGroupMode ? 'bg-white text-brand-600 shadow-sm dark:bg-slate-700 dark:text-brand-300' : 'text-slate-500'}`}>
                <UserPlus className="mr-1 inline h-4 w-4" /> New message
              </button>
              <button type="button" onClick={() => setIsGroupMode(true)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${isGroupMode ? 'bg-white text-brand-600 shadow-sm dark:bg-slate-700 dark:text-brand-300' : 'text-slate-500'}`}>
                <Users className="mr-1 inline h-4 w-4" /> New group
              </button>
            </div>
            {isGroupMode && (
              <>
                <input value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={64} placeholder="Group name" className="w-full rounded-xl bg-slate-100 px-3.5 py-2.5 text-base text-slate-900 outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:text-slate-100 md:text-sm" />
                <p className="text-[11px] text-slate-500">Select 2–49 people to start a group.</p>
              </>
            )}
            <input
              type="text"
              value={userSearchTerm}
              onChange={(e) => setUserSearchTerm(e.target.value)}
              placeholder="Search people..."
              className="w-full rounded-xl bg-slate-100 px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:text-slate-100 md:text-sm"
            />

            <div className="max-h-[40dvh] overflow-y-auto space-y-1">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1">
                Suggested
              </p>
              {searchedUsers.map((u) => (
                <button
                  key={u._id}
                  onClick={() => isGroupMode ? toggleGroupMember(u._id) : handleStartChatWithUser(u)}
                  className={`w-full min-h-12 flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left ${selectedGroupMembers.includes(u._id) ? 'bg-brand-50 dark:bg-brand-950/40' : ''}`}
                >
                  <Avatar src={u.avatar} alt={u.displayName} size="sm" isVerified={u.isVerified} />
                  <div className="truncate">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{u.displayName}</p>
                    <p className="text-[10px] text-slate-400 truncate">@{u.username}</p>
                  </div>
                  {isGroupMode && <input type="checkbox" tabIndex={-1} readOnly checked={selectedGroupMembers.includes(u._id)} className="h-4 w-4 accent-brand-600" />}
                </button>
              ))}
            </div>
            {newChatError && <p role="alert" className="text-xs text-rose-500">{newChatError}</p>}
            {isGroupMode && (
              <button type="button" onClick={handleCreateGroup} disabled={!groupName.trim() || selectedGroupMembers.length < 2 || isCreatingGroup} className="w-full min-h-11 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {isCreatingGroup ? 'Creating group…' : `Create group${selectedGroupMembers.length ? ` · ${selectedGroupMembers.length} selected` : ''}`}
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
