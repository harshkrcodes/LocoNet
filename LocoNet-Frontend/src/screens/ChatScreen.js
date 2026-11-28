import React, { useState, useRef, useLayoutEffect, useEffect } from 'react';
import {
  View, Text, TextInput, StyleSheet, FlatList,
  KeyboardAvoidingView, Platform, Pressable, Alert, TouchableOpacity
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons'; // Import Ionicons for call icons
import useStompChat from '../hooks/useStompChat';
import { colors, radius, spacing } from '../theme';
import api from '../services/api'; // Make sure this path is correct

const formatMessageTime = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatDateBadge = (timestamp) => {
  if (!timestamp) return 'Today';
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function ChatScreen({ route, navigation }) {
  const { receiverId, receiverName, shoutQuote } = route.params;
  const insets = useSafeAreaInsets();

  const { messages, isConnected, sendMessage } = useStompChat(receiverId);
  const [inputText, setInputText] = useState('');
  const [activeQuote, setActiveQuote] = useState(shoutQuote || null);
  const flatListRef = useRef();

  // Trust Engine States
  const [canAudioCall, setCanAudioCall] = useState(false);
  const [canVideoCall, setCanVideoCall] = useState(false);

  // Check Calling Permissions on load
  useEffect(() => {
    const fetchPermissions = async () => {
      try {
        const response = await api.get(`/api/users/permissions/${receiverId}`);
        setCanAudioCall(response.data.canAudioCall);
        setCanVideoCall(response.data.canVideoCall);
      } catch (error) {
        console.error("Error fetching call permissions:", error);
      }
    };
    fetchPermissions();
  }, [receiverId, messages.length]); // Re-check if new messages are sent

  // Setup Header with Block and Call icons
  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: false, // We use custom header below
    });
  }, [navigation]);

  const handleBlockUser = () => {
    Alert.alert(
      "Block " + receiverName + "?",
      "They won't be able to find your profile, messages, or location on LocoNet.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              await api.post(`/api/users/block/${receiverId}`);
              Alert.alert("Blocked", "User has been blocked and removed from your radar.");
              navigation.goBack();
            } catch (error) {
              console.error("Block error:", error);
              Alert.alert("Error", "Could not block user.");
            }
          }
        }
      ]
    );
  };

  const handleAudioCall = () => {
    if (!canAudioCall) {
      Alert.alert("Locked", "Send at least 1 message to unlock Audio Call.");
      return;
    }
    // TODO: Initiate Audio WebRTC Call here
    console.log("Initiating Audio Call...");
  };

  const handleVideoCall = () => {
    if (!canVideoCall) {
      Alert.alert("Locked", "Complete an Audio Call to unlock Video Call.");
      return;
    }
    // TODO: Initiate Video WebRTC Call here
    console.log("Initiating Video Call...");
  };

  const handleSend = () => {
    if (inputText.trim() === '') return;

    let finalPayload = inputText;

    if (activeQuote) {
      finalPayload = `📢 Replying to your Local Feed:\n"${activeQuote}"\n\n${inputText}`;
      setActiveQuote(null);
    }

    sendMessage(finalPayload);
    setInputText('');
  };

  const renderMessage = ({ item, index }) => {
    const isMe = item.receiverId === receiverId;
    const timeString = formatMessageTime(item.timestamp || Date.now());

    let showDateBadge = false;
    if (index === 0) {
      showDateBadge = true;
    } else {
      const currentMsgDate = new Date(item.timestamp || Date.now()).toDateString();
      const prevMsgDate = new Date(messages[index - 1]?.timestamp || Date.now()).toDateString();
      if (currentMsgDate !== prevMsgDate) showDateBadge = true;
    }

    return (
      <View>
        {showDateBadge && (
          <View style={styles.dateBadgeContainer}>
            <Text style={styles.dateBadgeText}>{formatDateBadge(item.timestamp || Date.now())}</Text>
          </View>
        )}
        <View style={[styles.msgWrapper, isMe ? styles.msgMe : styles.msgThem]}>
          <View style={[styles.msgBubble, isMe ? styles.bubbleMe : styles.bubbleThem]}>
            <Text style={[styles.msgText, isMe ? styles.textMe : styles.textThem]}>
              {item.content}
            </Text>
            <View style={styles.timeContainer}>
              <Text style={[styles.timeText, isMe ? styles.timeTextMe : styles.timeTextThem]}>
                {timeString}
              </Text>
              {isMe && <Text style={styles.tickText}>✓✓</Text>}
            </View>
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 25}
    >
      {/* Custom Header with Call and Block actions */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>{receiverName}</Text>
        <View style={[styles.statusDot, { backgroundColor: isConnected ? '#4CAF50' : '#F44336', marginRight: 10 }]} />

        <View style={styles.headerActions}>
          <TouchableOpacity onPress={handleAudioCall} style={styles.actionIcon} disabled={!canAudioCall}>
            <Ionicons name="call" size={20} color={canAudioCall ? colors.primary : colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleVideoCall} style={styles.actionIcon} disabled={!canVideoCall}>
            <Ionicons name="videocam" size={22} color={canVideoCall ? colors.primary : colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleBlockUser} style={styles.actionBlock}>
             <Text style={styles.blockText}>Block</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item, index) => item.id ? item.id.toString() : index.toString()}
        renderItem={renderMessage}
        contentContainerStyle={styles.listContent}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
      />

      {activeQuote && (
        <View style={styles.quoteBanner}>
          <View style={styles.quoteContent}>
            <Text style={styles.quoteTitle}>Replying to Local Feed</Text>
            <Text style={styles.quoteText} numberOfLines={2}>"{activeQuote}"</Text>
          </View>
          <Pressable
            onPress={() => setActiveQuote(null)}
            style={styles.quoteClose}
            hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
          >
            <Text style={styles.quoteCloseText}>✕</Text>
          </Pressable>
        </View>
      )}

      <View style={[styles.inputContainer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        <TextInput
          style={styles.input}
          placeholder="Type a message..."
          placeholderTextColor={colors.textMuted}
          value={inputText}
          onChangeText={setInputText}
          multiline
        />
        <Pressable
          style={[styles.sendBtn, !inputText.trim() && styles.sendBtnDisabled]}
          onPress={handleSend}
          disabled={!inputText.trim()}
        >
          <Text style={styles.sendBtnText}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm, backgroundColor: colors.surface,
    borderBottomWidth: 1, borderBottomColor: '#E5E5E5'
  },
  backBtn: { paddingRight: spacing.sm, justifyContent: 'center' },
  backText: { color: colors.primary, fontSize: 22, fontWeight: '700' },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.text },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  actionIcon: { paddingHorizontal: 8 },
  actionBlock: { marginLeft: 8, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: '#FFEBEE', borderRadius: 4 },
  blockText: { color: '#D32F2F', fontWeight: 'bold', fontSize: 13 },
  listContent: { padding: spacing.md, gap: spacing.sm },
  dateBadgeContainer: { alignItems: 'center', marginVertical: 12 },
  dateBadgeText: {
    backgroundColor: '#E0E0E0', color: '#555', paddingHorizontal: 12,
    paddingVertical: 4, borderRadius: 12, fontSize: 12, overflow: 'hidden'
  },
  msgWrapper: { width: '100%', flexDirection: 'row', marginVertical: 4 },
  msgMe: { justifyContent: 'flex-end' },
  msgThem: { justifyContent: 'flex-start' },
  msgBubble: {
    maxWidth: '80%', paddingHorizontal: 12, paddingTop: 10,
    paddingBottom: 8, borderRadius: radius.lg
  },
  bubbleMe: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: colors.surface, borderBottomLeftRadius: 4 },
  msgText: { fontSize: 15, lineHeight: 20 },
  textMe: { color: '#FFFFFF' },
  textThem: { color: colors.text },
  timeContainer: {
    flexDirection: 'row', justifyContent: 'flex-end',
    alignItems: 'center', marginTop: 4, marginLeft: 10
  },
  timeText: { fontSize: 10 },
  timeTextMe: { color: 'rgba(255, 255, 255, 0.7)' },
  timeTextThem: { color: colors.textMuted },
  tickText: { color: '#BBDEFB', fontSize: 10, marginLeft: 4, fontWeight: 'bold' },
  quoteBanner: {
    flexDirection: 'row', backgroundColor: '#F5F5F5', marginHorizontal: spacing.md,
    borderLeftWidth: 4, borderLeftColor: colors.primary, borderRadius: 4,
    padding: 8, marginBottom: 8, alignItems: 'center'
  },
  quoteContent: { flex: 1 },
  quoteTitle: { color: colors.primary, fontSize: 12, fontWeight: '700', marginBottom: 2 },
  quoteText: { color: '#555', fontSize: 13, fontStyle: 'italic' },
  quoteClose: { padding: 8, justifyContent: 'center', alignItems: 'center' },
  quoteCloseText: { color: '#888', fontSize: 18, fontWeight: 'bold' },
  inputContainer: {
    flexDirection: 'row', padding: spacing.sm, paddingHorizontal: spacing.md,
    backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: '#E5E5E5',
    alignItems: 'flex-end'
  },
  input: {
    flex: 1, backgroundColor: colors.background, borderRadius: radius.md,
    paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10,
    fontSize: 15, color: colors.text, maxHeight: 100
  },
  sendBtn: {
    marginLeft: spacing.sm, backgroundColor: colors.primary,
    borderRadius: radius.md, paddingHorizontal: 16, height: 40,
    justifyContent: 'center', alignItems: 'center'
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendBtnText: { color: '#FFF', fontWeight: '700', fontSize: 15 }
});