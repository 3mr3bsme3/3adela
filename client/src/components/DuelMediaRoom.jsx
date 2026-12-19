import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Camera, 
  CameraOff, 
  Mic, 
  MicOff, 
  Monitor, 
  MonitorOff, 
  Maximize2, 
  Minimize2, 
  Volume2, 
  VolumeX, 
  Radio, 
  Headphones,
  User
} from 'lucide-react';
import { Room, RoomEvent, VideoPresets } from 'livekit-client';
import api from '../services/api';
import socket from '../services/socket';

/**
 * DuelMediaRoom
 * High-performance Video, Audio & Screen-Sharing Component
 * Powered by LiveKit Cloud with automatic native WebRTC P2P fallback.
 * Discord-style Theater mode rendered via React Portal to document.body.
 */
export default function DuelMediaRoom({ 
  matchId, 
  user, 
  opponent, 
  matchStarted 
}) {
  const [provider, setProvider] = useState('livekit'); // 'livekit' | 'webrtc'
  const [livekitConnected, setLivekitConnected] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  const [isScreenShareOn, setIsScreenShareOn] = useState(false);
  const [isLoopbackOn, setIsLoopbackOn] = useState(false); // Self-test mic loopback
  const [micLevel, setMicLevel] = useState(0);             // 0 - 100 live mic input meter
  const [isExpanded, setIsExpanded] = useState(true);
  const [theaterTile, setTheaterTile] = useState(null); // 'local' | 'remote' | null
  const [remoteMediaState, setRemoteMediaState] = useState({
    isCameraOn: false,
    isMicOn: false,
    isScreenShareOn: false
  });
  const [mediaError, setMediaError] = useState(null);

  // Refs to avoid stale closures in WebRTC callbacks
  const remoteMicOnRef = useRef(false);
  const localStateRef = useRef({ isCameraOn: false, isMicOn: false, isScreenShareOn: false });
  useEffect(() => {
    localStateRef.current = { isCameraOn, isMicOn, isScreenShareOn };
  }, [isCameraOn, isMicOn, isScreenShareOn]);

  // LiveKit Refs
  const lkRoomRef = useRef(null);

  // Native WebRTC Fallback Refs
  const pcRef = useRef(null);
  const signalQueueRef = useRef(Promise.resolve());
  const pendingCandidatesRef = useRef([]);
  const audioSenderRef = useRef(null);
  const videoSenderRef = useRef(null);
  const localStreamRef = useRef(null);      // camera stream
  const localAudioStreamRef = useRef(null); // mic-only stream
  const localScreenStreamRef = useRef(null);
  const remoteVideoStreamRef = useRef(null);
  const remoteAudioStreamRef = useRef(null);

  // Web Audio API analyser refs for live mic level indicator
  const audioContextRef = useRef(null);
  const analyserIntervalRef = useRef(null);

  // Video & Audio element refs — in-tile (small)
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const loopbackAudioRef = useRef(null);

  // Theater video refs — rendered via Portal into document.body
  const localTheaterRef = useRef(null);
  const remoteTheaterRef = useRef(null);

  const opponentName = opponent?.display_name || opponent?.username || 'المنافس';
  const myAvatarUrl = user?.avatar_url && !String(user.avatar_url).includes('default_warrior.png') ? user.avatar_url : null;
  const rawOppAvatar = opponent?.avatar_url || opponent?.avatarUrl || null;
  const opponentAvatarUrl = rawOppAvatar && !String(rawOppAvatar).includes('default_warrior.png') ? rawOppAvatar : null;

  // Keep remote video elements bound to the live remote MediaStream across re-renders / theater toggle
  useEffect(() => {
    const stream = remoteVideoStreamRef.current;
    if (!stream) return;
    if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== stream) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteTheaterRef.current && remoteTheaterRef.current.srcObject !== stream) {
      remoteTheaterRef.current.srcObject = stream;
      remoteTheaterRef.current.play().catch(() => {});
    }
  }, [remoteMediaState.isCameraOn, remoteMediaState.isScreenShareOn, theaterTile, isExpanded]);

  // Sync remoteAudioRef mute state whenever remoteMediaState.isMicOn changes
  useEffect(() => {
    remoteMicOnRef.current = remoteMediaState.isMicOn;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !remoteMediaState.isMicOn;
      remoteAudioRef.current.volume = 1.0;
      if (remoteMediaState.isMicOn && remoteAudioRef.current.srcObject) {
        remoteAudioRef.current.play().catch(() => {});
      }
    }
  }, [remoteMediaState.isMicOn]);

  // Sync loopback self-test audio
  useEffect(() => {
    if (loopbackAudioRef.current) {
      if (isMicOn && isLoopbackOn && localAudioStreamRef.current) {
        loopbackAudioRef.current.srcObject = localAudioStreamRef.current;
        loopbackAudioRef.current.muted = false;
        loopbackAudioRef.current.volume = 1.0;
        loopbackAudioRef.current.play().catch(() => {});
      } else {
        loopbackAudioRef.current.muted = true;
        loopbackAudioRef.current.srcObject = null;
      }
    }
  }, [isMicOn, isLoopbackOn]);

  // ESC key to close theater mode
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setTheaterTile(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Start / Stop Web Audio API Mic Level Meter
  const startMicAnalyser = (stream) => {
    stopMicAnalyser();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      audioContextRef.current = ctx;

      analyserIntervalRef.current = setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        const normalized = Math.min(100, Math.round((avg / 90) * 100));
        setMicLevel(normalized);
      }, 80);
    } catch (e) {
      // Ignore audio context errors
    }
  };

  const stopMicAnalyser = () => {
    if (analyserIntervalRef.current) {
      clearInterval(analyserIntervalRef.current);
      analyserIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setMicLevel(0);
  };

  // Helper to create & send a WebRTC Offer (strictly serialized via signalQueueRef)
  const sendWebRtcOffer = (iceRestart = false) => {
    signalQueueRef.current = signalQueueRef.current.then(async () => {
      if (!pcRef.current) return;
      const pc = pcRef.current;
      try {
        if (pc.signalingState !== 'stable') return;
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
          iceRestart
        });
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        socket.emit('media_signal', {
          roomId: matchId,
          senderId: user?.id,
          signal: pc.localDescription,
          type: 'offer'
        });
      } catch (e) {
        console.warn('[WebRTC CreateOffer Error]', e);
      }
    });
    return signalQueueRef.current;
  };

  // 1. Initialize LiveKit or WebRTC connection on mount
  useEffect(() => {
    let isMounted = true;

    // Join dedicated socket media room so signaling works in both 1v1 and Team Duels
    if (matchId) {
      socket.emit('join_media_room', { roomId: matchId, userId: user?.id });
    }

    async function initMedia() {
      try {
        const res = await api.get(`/duels/${matchId}/livekit-token`);
        const { provider: selectedProvider, token, url } = res.data;

        if (selectedProvider === 'livekit' && token && url) {
          setProvider('livekit');
          const room = new Room({
            adaptiveStream: true,
            dynacast: true,
            videoCaptureDefaults: {
              resolution: VideoPresets.h540.resolution
            }
          });
          lkRoomRef.current = room;

          // Handle remote track subscriptions
          room.on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === 'video') {
              if (remoteVideoRef.current) {
                track.attach(remoteVideoRef.current);
              }
              if (remoteTheaterRef.current) {
                track.attach(remoteTheaterRef.current);
              }
              setRemoteMediaState(prev => ({ ...prev, isCameraOn: true }));
            } else if (track.kind === 'audio') {
              remoteMicOnRef.current = true;
              setRemoteMediaState(prev => ({ ...prev, isMicOn: true }));
              if (remoteAudioRef.current) {
                track.attach(remoteAudioRef.current);
                remoteAudioRef.current.muted = false;
                remoteAudioRef.current.volume = 1.0;
                remoteAudioRef.current.play().catch(() => {});
              }
            }
          });

          room.on(RoomEvent.TrackUnsubscribed, (track) => {
            track.detach();
            if (track.kind === 'video') {
              setRemoteMediaState(prev => ({ ...prev, isCameraOn: false, isScreenShareOn: false }));
            } else if (track.kind === 'audio') {
              remoteMicOnRef.current = false;
              setRemoteMediaState(prev => ({ ...prev, isMicOn: false }));
            }
          });

          room.on(RoomEvent.Disconnected, () => {
            setLivekitConnected(false);
          });

          await room.connect(url, token);
          if (isMounted) setLivekitConnected(true);
        } else {
          setProvider('webrtc');
          initWebRtcP2P();
        }
      } catch (err) {
        console.warn('[Media Room] LiveKit fallback to WebRTC:', err.message);
        setProvider('webrtc');
        initWebRtcP2P();
      }
    }

    initMedia();

    return () => {
      isMounted = false;
      cleanupMedia();
    };
  }, [matchId]);

  // 2. Native WebRTC P2P setup
  const initWebRtcP2P = () => {
    if (pcRef.current) {
      try { pcRef.current.close(); } catch (e) {}
    }

    const pc = new RTCPeerConnection({
      iceCandidatePoolSize: 4,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        {
          urls: 'turn:openrelay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:openrelay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turns:openrelay.metered.ca:443?transport=tcp',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        }
      ]
    });
    pcRef.current = pc;

    pc.oniceconnectionstatechange = () => {
      console.log('[WebRTC ICE State]', pc.iceConnectionState);
      if (pc.iceConnectionState === 'failed') {
        const isInitiator = !opponent?.id || Number(user?.id) > Number(opponent?.id);
        if (isInitiator) {
          setTimeout(() => {
            if (pcRef.current === pc && pc.iceConnectionState === 'failed') {
              sendWebRtcOffer(true);
            }
          }, 1500);
        }
      }
    };

    pc.ontrack = (event) => {
      const track = event.track;
      if (!track) return;

      if (track.kind === 'video') {
        const videoStream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([track]);
        remoteVideoStreamRef.current = videoStream;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = videoStream;
          remoteVideoRef.current.play().catch(() => {});
        }
        if (remoteTheaterRef.current) {
          remoteTheaterRef.current.srcObject = videoStream;
          remoteTheaterRef.current.play().catch(() => {});
        }
        setRemoteMediaState(prev => ({ ...prev, isCameraOn: true }));
      } else if (track.kind === 'audio') {
        const audioStream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([track]);
        remoteAudioStreamRef.current = audioStream;
        remoteMicOnRef.current = true;
        setRemoteMediaState(prev => ({ ...prev, isMicOn: true }));

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = audioStream;
          remoteAudioRef.current.muted = false;
          remoteAudioRef.current.volume = 1.0;
          remoteAudioRef.current.play().catch((err) => {
            console.warn('[Remote Audio Autoplay Note]', err.message);
          });
        }
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('media_signal', {
          roomId: matchId,
          senderId: user?.id,
          signal: event.candidate,
          type: 'candidate'
        });
      }
    };
  };

  // Flush queued ICE candidates after remoteDescription is set
  const flushPendingCandidates = async () => {
    if (!pcRef.current || !pcRef.current.remoteDescription) return;
    while (pendingCandidatesRef.current.length > 0) {
      const candidate = pendingCandidatesRef.current.shift();
      try {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn('[ICE Candidate Flush Warning]', e);
      }
    }
  };

  // 3. Socket event listeners (strictly serialized Perfect Negotiation)
  useEffect(() => {
    const onMediaSignal = ({ senderId, signal, type }) => {
      if (senderId && user?.id && Number(senderId) === Number(user.id)) return;
      if (lkRoomRef.current) return;

      signalQueueRef.current = signalQueueRef.current.then(async () => {
        if (!pcRef.current) initWebRtcP2P();
        const pc = pcRef.current;
        if (!pc) return;

        try {
          if (type === 'offer') {
            const isPolite = senderId && user?.id ? Number(user.id) < Number(senderId) : true;
            if (pc.signalingState !== 'stable') {
              if (!isPolite) {
                // Impolite peer ignores colliding offer; polite peer will accept ours
                return;
              }
              await Promise.all([
                pc.setLocalDescription({ type: 'rollback' }),
                pc.setRemoteDescription(new RTCSessionDescription(signal))
              ]);
            } else {
              await pc.setRemoteDescription(new RTCSessionDescription(signal));
            }
            await flushPendingCandidates();

            if (pc.signalingState === 'have-remote-offer') {
              const answer = await pc.createAnswer();
              if (pc.signalingState === 'have-remote-offer') {
                await pc.setLocalDescription(answer);
                socket.emit('media_signal', {
                  roomId: matchId,
                  senderId: user?.id,
                  signal: pc.localDescription,
                  type: 'answer'
                });
              }
            }
          } else if (type === 'answer') {
            if (pc.signalingState === 'have-local-offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(signal));
              await flushPendingCandidates();
            }
          } else if (type === 'candidate') {
            if (pc.remoteDescription && pc.remoteDescription.type) {
              await pc.addIceCandidate(new RTCIceCandidate(signal));
            } else {
              pendingCandidatesRef.current.push(signal);
            }
          }
        } catch (e) {
          console.warn('[WebRTC Signal Error]', e);
        }
      });
    };

    const onMediaStateUpdated = ({ userId, isCameraOn: cam, isMicOn: mic, isScreenShareOn: scr }) => {
      if (Number(userId) !== Number(user?.id)) {
        const nextMic = Boolean(mic);
        remoteMicOnRef.current = nextMic;
        setRemoteMediaState({
          isCameraOn: Boolean(cam),
          isMicOn: nextMic,
          isScreenShareOn: Boolean(scr)
        });
        if (remoteAudioRef.current) {
          remoteAudioRef.current.muted = !nextMic;
          if (nextMic && remoteAudioRef.current.srcObject) {
            remoteAudioRef.current.play().catch(() => {});
          }
        }
      }
    };

    const onPeerJoinedMedia = async ({ userId }) => {
      if (Number(userId) === Number(user?.id)) return;
      const { isCameraOn: cam, isMicOn: mic, isScreenShareOn: scr } = localStateRef.current;
      if (cam || mic || scr) {
        socket.emit('media_state_changed', {
          roomId: matchId,
          userId: user?.id,
          isCameraOn: cam,
          isMicOn: mic,
          isScreenShareOn: scr
        });
        if (provider === 'webrtc' && pcRef.current) {
          await sendWebRtcOffer();
        }
      }
    };

    socket.on('media_signal', onMediaSignal);
    socket.on('media_state_updated', onMediaStateUpdated);
    socket.on('peer_joined_media', onPeerJoinedMedia);

    return () => {
      socket.off('media_signal', onMediaSignal);
      socket.off('media_state_updated', onMediaStateUpdated);
      socket.off('peer_joined_media', onPeerJoinedMedia);
    };
  }, [matchId, user?.id, provider]);

  const redirectToSecureOrigin = () => {
    const host = window.location.hostname;
    const secureHost = /^\d+\.\d+\.\d+\.\d+$/.test(host)
      ? `${host.replace(/\./g, '-')}.sslip.io`
      : host;
    let hash = window.location.hash;
    try {
      const token = localStorage.getItem('token');
      const savedUser = localStorage.getItem('user');
      if (token && savedUser) {
        const payload = JSON.stringify({ token, user: JSON.parse(savedUser) });
        const b64 = window.btoa(unescape(encodeURIComponent(payload)));
        hash = `#auth_bridge=${encodeURIComponent(b64)}`;
      }
    } catch (e) {}
    window.location.href = `https://${secureHost}${window.location.pathname}${window.location.search}${hash}`;
  };

  // 4. Toggle Camera
  const toggleCamera = async () => {
    setMediaError(null);
    const nextState = !isCameraOn;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
          setMediaError('جارٍ تحويلك تلقائياً إلى الرابط المشفر (HTTPS) لتفعيل الكاميرا والمايك...');
          redirectToSecureOrigin();
          return;
        }
        setMediaError('المتصفح يمنع الوصول للكاميرا على الروابط غير المشفرة (HTTP). استخدم HTTPS.');
        return;
      }

      if (provider === 'livekit' && lkRoomRef.current) {
        await lkRoomRef.current.localParticipant.setCameraEnabled(nextState);
        if (nextState) {
          const videoTrack = Array.from(lkRoomRef.current.localParticipant.videoTrackPublications.values())[0]?.videoTrack;
          if (videoTrack && localVideoRef.current) {
            videoTrack.attach(localVideoRef.current);
          }
          if (videoTrack && localTheaterRef.current) {
            videoTrack.attach(localTheaterRef.current);
          }
        }
      } else {
        if (!pcRef.current) initWebRtcP2P();
        if (nextState) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          localStreamRef.current = stream;

          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
            localVideoRef.current.play().catch(() => {});
          }
          if (localTheaterRef.current) {
            localTheaterRef.current.srcObject = stream;
            localTheaterRef.current.play().catch(() => {});
          }

          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack && pcRef.current) {
            if (videoSenderRef.current) {
              await videoSenderRef.current.replaceTrack(videoTrack);
            } else {
              videoSenderRef.current = pcRef.current.addTrack(videoTrack, stream);
            }
            await sendWebRtcOffer();
          }
        } else {
          localStreamRef.current?.getVideoTracks().forEach(track => {
            track.enabled = false;
            track.stop();
          });
          localStreamRef.current = null;
          if (videoSenderRef.current) {
            await videoSenderRef.current.replaceTrack(null).catch(() => {});
          }
          if (localVideoRef.current) localVideoRef.current.srcObject = null;
          if (localTheaterRef.current) localTheaterRef.current.srcObject = null;
          if (theaterTile === 'local' && !isScreenShareOn) setTheaterTile(null);
        }
      }

      setIsCameraOn(nextState);
      socket.emit('media_state_changed', {
        roomId: matchId,
        userId: user?.id,
        isCameraOn: nextState,
        isMicOn,
        isScreenShareOn
      });
    } catch (err) {
      console.error('[Camera Error]', err);
      setMediaError('تعذر الوصول للكاميرا. تأكد من منح الإذن للمتصفح.');
    }
  };

  // 5. Toggle Microphone
  const toggleMicrophone = async () => {
    setMediaError(null);
    const nextState = !isMicOn;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
          setMediaError('جارٍ تحويلك تلقائياً إلى الرابط المشفر (HTTPS) لتفعيل الكاميرا والمايك...');
          redirectToSecureOrigin();
          return;
        }
        setMediaError('المتصفح يمنع الوصول للميكروفون على الروابط غير المشفرة (HTTP). استخدم HTTPS.');
        return;
      }

      if (provider === 'livekit' && lkRoomRef.current) {
        await lkRoomRef.current.localParticipant.setMicrophoneEnabled(nextState);
        if (nextState) {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false
          });
          localAudioStreamRef.current = audioStream;
          startMicAnalyser(audioStream);
        } else {
          stopMicAnalyser();
          localAudioStreamRef.current?.getTracks().forEach(t => t.stop());
          localAudioStreamRef.current = null;
          setIsLoopbackOn(false);
        }
      } else {
        if (!pcRef.current) initWebRtcP2P();

        if (nextState) {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            },
            video: false
          });
          localAudioStreamRef.current = audioStream;
          startMicAnalyser(audioStream);

          const audioTrack = audioStream.getAudioTracks()[0];
          if (audioTrack && pcRef.current) {
            audioTrack.enabled = true;
            if (audioSenderRef.current) {
              await audioSenderRef.current.replaceTrack(audioTrack);
            } else {
              audioSenderRef.current = pcRef.current.addTrack(audioTrack, audioStream);
            }
            await sendWebRtcOffer();
          }
        } else {
          stopMicAnalyser();
          setIsLoopbackOn(false);
          localAudioStreamRef.current?.getAudioTracks().forEach(track => {
            track.enabled = false;
            track.stop();
          });
          localAudioStreamRef.current = null;

          if (audioSenderRef.current) {
            await audioSenderRef.current.replaceTrack(null).catch(() => {});
          }
        }
      }

      setIsMicOn(nextState);
      socket.emit('media_state_changed', {
        roomId: matchId,
        userId: user?.id,
        isCameraOn,
        isMicOn: nextState,
        isScreenShareOn
      });
    } catch (err) {
      console.error('[Mic Error]', err);
      setMediaError('تعذر الوصول للميكروفون. تأكد من توصيل المايك ومنح الإذن للمتصفح.');
    }
  };

  // 6. Toggle Screen Sharing
  const toggleScreenShare = async () => {
    setMediaError(null);
    const nextState = !isScreenShareOn;
    try {
      if (nextState) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
            setMediaError('جارٍ تحويلك تلقائياً إلى الرابط المشفر (HTTPS) لتفعيل مشاركة الشاشة...');
            redirectToSecureOrigin();
            return;
          }
          setMediaError('المتصفح يمنع مشاركة الشاشة على الروابط غير المشفرة (HTTP). استخدم HTTPS.');
          return;
        }
        if (provider === 'livekit' && lkRoomRef.current) {
          await lkRoomRef.current.localParticipant.setScreenShareEnabled(true);
        } else {
          if (!pcRef.current) initWebRtcP2P();
          const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
          localScreenStreamRef.current = screenStream;

          if (localVideoRef.current) {
            localVideoRef.current.srcObject = screenStream;
            localVideoRef.current.play().catch(() => {});
          }
          if (localTheaterRef.current) {
            localTheaterRef.current.srcObject = screenStream;
            localTheaterRef.current.play().catch(() => {});
          }

          const screenTrack = screenStream.getVideoTracks()[0];
          if (screenTrack) {
            screenTrack.onended = () => {
              setIsScreenShareOn(false);
              if (theaterTile === 'local' && !isCameraOn) setTheaterTile(null);
              socket.emit('media_state_changed', {
                roomId: matchId,
                userId: user?.id,
                isCameraOn,
                isMicOn,
                isScreenShareOn: false
              });
            };

            if (pcRef.current) {
              if (videoSenderRef.current) {
                await videoSenderRef.current.replaceTrack(screenTrack);
              } else {
                videoSenderRef.current = pcRef.current.addTrack(screenTrack, screenStream);
              }
              await sendWebRtcOffer();
            }
          }
        }
      } else {
        if (provider === 'livekit' && lkRoomRef.current) {
          await lkRoomRef.current.localParticipant.setScreenShareEnabled(false);
        } else {
          localScreenStreamRef.current?.getTracks().forEach(track => {
            track.enabled = false;
            track.stop();
          });
          localScreenStreamRef.current = null;

          // Restore camera if it was on
          if (isCameraOn && localStreamRef.current && localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
            localVideoRef.current.play().catch(() => {});
            const camTrack = localStreamRef.current.getVideoTracks()[0];
            if (camTrack && videoSenderRef.current) {
              await videoSenderRef.current.replaceTrack(camTrack).catch(() => {});
            }
          } else {
            if (localVideoRef.current) localVideoRef.current.srcObject = null;
            if (videoSenderRef.current) {
              await videoSenderRef.current.replaceTrack(null).catch(() => {});
            }
          }
          if (theaterTile === 'local' && !isCameraOn) setTheaterTile(null);
        }
      }

      setIsScreenShareOn(nextState);
      socket.emit('media_state_changed', {
        roomId: matchId,
        userId: user?.id,
        isCameraOn,
        isMicOn,
        isScreenShareOn: nextState
      });
    } catch (err) {
      console.error('[ScreenShare Error]', err);
      setIsScreenShareOn(false);
    }
  };

  const cleanupMedia = () => {
    try {
      stopMicAnalyser();
      lkRoomRef.current?.disconnect();
      pcRef.current?.close();
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localAudioStreamRef.current?.getTracks().forEach(t => t.stop());
      localScreenStreamRef.current?.getTracks().forEach(t => t.stop());
    } catch (e) {
      // Ignore
    }
  };

  const hasAnyActiveMedia = isCameraOn || isScreenShareOn || remoteMediaState.isCameraOn || remoteMediaState.isScreenShareOn;

  // Discord-style Theater Fullscreen Portal (Mounted to document.body)
  const TheaterPortal = () => {
    if (!theaterTile) return null;
    const isLocal = theaterTile === 'local';
    const label = isLocal
      ? `بثك المباشر ${isScreenShareOn ? '• مشاركة الشاشة' : (isCameraOn ? '• الكاميرا' : '')}`
      : `بث ${opponentName} ${remoteMediaState.isScreenShareOn ? '• مشاركة الشاشة' : (remoteMediaState.isCameraOn ? '• الكاميرا' : '')}`;

    return createPortal(
      <div
        className="fixed inset-0 z-[99999] bg-[#07090e]/98 backdrop-blur-2xl flex flex-col select-none animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget) setTheaterTile(null);
        }}
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-black/40 flex-shrink-0">
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 rounded-full ${isLocal ? 'bg-cyan-400' : 'bg-amber-400'} animate-ping`} />
            <span className="font-extrabold text-white text-base tracking-wide">{label}</span>
            <span className="text-xs text-slate-400 font-mono hidden sm:inline px-2 py-0.5 rounded bg-white/5 border border-white/10">
              {provider === 'livekit' ? 'LiveKit Cloud HD' : 'P2P WebRTC HD'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400 hidden md:inline font-mono">
              اضغط <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-bold">ESC</kbd> للخروج
            </span>
            <button
              type="button"
              onClick={() => setTheaterTile(null)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40 text-xs font-black transition-all shadow-lg"
              title="تصغير الشاشة (ESC)"
            >
              <Minimize2 className="w-4 h-4" />
              <span>تصغير الشاشة</span>
            </button>
          </div>
        </div>

        {/* Video Stage Area */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-6 overflow-hidden relative">
          <video
            ref={(el) => {
              if (!el) return;
              if (isLocal) {
                localTheaterRef.current = el;
                const src = localVideoRef.current?.srcObject || localScreenStreamRef.current || localStreamRef.current;
                if (src && el.srcObject !== src) {
                  el.srcObject = src;
                  el.play().catch(() => {});
                }
              } else {
                remoteTheaterRef.current = el;
                const src = remoteVideoRef.current?.srcObject;
                if (src && el.srcObject !== src) {
                  el.srcObject = src;
                  el.play().catch(() => {});
                }
              }
            }}
            autoPlay
            playsInline
            muted={true} // ALWAYS MUTED — audio is routed through remoteAudioRef
            className="w-full h-full max-w-7xl max-h-[82vh] object-contain rounded-2xl shadow-2xl border border-white/10 bg-black/60"
          />
        </div>

        {/* Discord-style Floating Bottom Control Bar */}
        <div className="pb-6 pt-2 flex items-center justify-center flex-shrink-0">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-slate-900/90 border border-white/15 shadow-[0_0_30px_rgba(0,0,0,0.8)] backdrop-blur-xl">
            {/* Mic Button */}
            <button
              onClick={toggleMicrophone}
              className={`p-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border ${
                isMicOn
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-slate-800 border-white/10 text-slate-400 hover:text-white'
              }`}
              title={isMicOn ? 'كتم المايك' : 'تشغيل المايك'}
            >
              {isMicOn ? <Mic className="w-4 h-4 text-emerald-400" /> : <MicOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{isMicOn ? 'المايك شغال' : 'المايك مكتوم'}</span>
            </button>

            {/* Camera Button */}
            <button
              onClick={toggleCamera}
              className={`p-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border ${
                isCameraOn
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'bg-slate-800 border-white/10 text-slate-400 hover:text-white'
              }`}
              title={isCameraOn ? 'إغلاق الكاميرا' : 'فتح الكاميرا'}
            >
              {isCameraOn ? <Camera className="w-4 h-4 text-cyan-400" /> : <CameraOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{isCameraOn ? 'الكاميرا' : 'فتح الكاميرا'}</span>
            </button>

            {/* Screen Share Button */}
            <button
              onClick={toggleScreenShare}
              className={`p-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border ${
                isScreenShareOn
                  ? 'bg-purple-500/20 border-purple-400 text-purple-300'
                  : 'bg-slate-800 border-white/10 text-slate-400 hover:text-white'
              }`}
              title={isScreenShareOn ? 'إيقاف مشاركة الشاشة' : 'مشاركة الشاشة'}
            >
              {isScreenShareOn ? <MonitorOff className="w-4 h-4 text-purple-400" /> : <Monitor className="w-4 h-4" />}
              <span className="hidden sm:inline">{isScreenShareOn ? 'إيقاف الشير' : 'شير اسكرين'}</span>
            </button>

            <div className="w-[1px] h-6 bg-white/10 mx-1" />

            {/* Exit Theater Button */}
            <button
              onClick={() => setTheaterTile(null)}
              className="p-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs font-bold transition-all flex items-center gap-1.5"
              title="خروج من وضع ملء الشاشة (ESC)"
            >
              <Minimize2 className="w-4 h-4" />
              <span className="hidden sm:inline">إنهاء العرض الكامل</span>
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  };

  return (
    <>
      {/* Discord-style Theater Portal */}
      <TheaterPortal />

      <div className="rounded-2xl border border-cyan-500/25 bg-[#070b16]/95 backdrop-blur-xl p-3 sm:p-4 shadow-[0_0_30px_rgba(6,182,212,0.12)] transition-all">
        {/* Dedicated Audio Element for Remote Sound — autoPlay & synced with remote mic state */}
        <audio ref={remoteAudioRef} autoPlay playsInline />
        {/* Optional Loopback Audio Element for Self-Testing Microphone */}
        <audio ref={loopbackAudioRef} autoPlay playsInline muted={!isLoopbackOn} />

        {/* Header bar */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="relative flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-400/30 text-cyan-400">
              <Radio className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs sm:text-sm text-white">
                  غرفة الصوت والفيديو المباشر (Live CP Stream)
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-400/25">
                  {provider === 'livekit' ? 'LiveKit Cloud' : 'P2P WebRTC'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 hidden sm:block">
                تحدث مباشرة مع منافسك، افتح الكاميرا، أو شارك الشاشة أثناء حل المسائل.
              </p>
            </div>
          </div>

          {/* Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {/* Mic Button with Live Voice Level Bar */}
            <button
              onClick={toggleMicrophone}
              title={isMicOn ? 'كتم الميكروفون' : 'تشغيل الميكروفون'}
              className={`relative overflow-hidden p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border shadow-sm ${
                isMicOn
                  ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-800/80 border-white/10 text-slate-400 hover:text-white hover:bg-slate-700/80'
              }`}
            >
              {isMicOn && (
                <span
                  className="absolute bottom-0 left-0 h-1 bg-emerald-400 transition-all duration-75"
                  style={{ width: `${Math.max(8, micLevel)}%` }}
                />
              )}
              {isMicOn ? <Mic className="w-4 h-4 text-emerald-400 animate-pulse" /> : <MicOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{isMicOn ? 'المايك شغال' : 'تشغيل المايك'}</span>
            </button>

            {/* Self-Test (Loopback) Button when Mic is On */}
            {isMicOn && (
              <button
                onClick={() => setIsLoopbackOn(prev => !prev)}
                title="سماع صوتي لاختبار المايكروفون"
                className={`p-2 sm:px-2.5 sm:py-2 rounded-xl text-[11px] font-bold transition-all flex items-center gap-1 border ${
                  isLoopbackOn
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-slate-800/80 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{isLoopbackOn ? 'إيقاف سماع صوتي' : 'اختبار صوتي'}</span>
              </button>
            )}

            {/* Camera Button */}
            <button
              onClick={toggleCamera}
              title={isCameraOn ? 'إغلاق الكاميرا' : 'تشغيل الكاميرا'}
              className={`p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border shadow-sm ${
                isCameraOn
                  ? 'bg-cyan-500/15 border-cyan-400 text-cyan-300 hover:bg-cyan-500/25'
                  : 'bg-slate-800/80 border-white/10 text-slate-400 hover:text-white hover:bg-slate-700/80'
              }`}
            >
              {isCameraOn ? <Camera className="w-4 h-4 text-cyan-400" /> : <CameraOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{isCameraOn ? 'الكاميرا شغالة' : 'فتح الكاميرا'}</span>
            </button>

            {/* Screen Share Button */}
            <button
              onClick={toggleScreenShare}
              title={isScreenShareOn ? 'إيقاف مشاركة الشاشة' : 'مشاركة الشاشة (Screen Share)'}
              className={`p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border shadow-sm ${
                isScreenShareOn
                  ? 'bg-purple-500/15 border-purple-400 text-purple-300 hover:bg-purple-500/25'
                  : 'bg-slate-800/80 border-white/10 text-slate-400 hover:text-white hover:bg-slate-700/80'
              }`}
            >
              {isScreenShareOn ? <MonitorOff className="w-4 h-4 text-purple-400" /> : <Monitor className="w-4 h-4" />}
              <span className="hidden sm:inline">{isScreenShareOn ? 'إيقاف الشاشة' : 'شير اسكرين'}</span>
            </button>

            {/* Toggle Expand/Collapse */}
            {hasAnyActiveMedia && (
              <button
                onClick={() => setIsExpanded(prev => !prev)}
                className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-slate-300 text-xs transition-all"
                title={isExpanded ? 'طي الألواح' : 'عرض الألواح'}
              >
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>

        {/* Error alert */}
        {mediaError && (
          <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/25 text-red-300 text-xs flex items-center gap-2">
            <span>⚠️ {mediaError}</span>
          </div>
        )}

        {/* Video Tiles */}
        {isExpanded && (
          <div className={`mt-3.5 grid gap-3 transition-all ${
            hasAnyActiveMedia ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'
          }`}>
            {/* Local Player Tile */}
            <div className="relative rounded-xl overflow-hidden bg-[#04060c] border border-white/10 aspect-video flex items-center justify-center shadow-inner group">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${isCameraOn || isScreenShareOn ? 'block' : 'hidden'}`}
              />

              {(!isCameraOn && !isScreenShareOn) && (
                <div className="flex flex-col items-center justify-center p-4 text-center">
                  <div
                    className={`w-12 h-12 rounded-full bg-cyan-500/10 border flex items-center justify-center mb-2 transition-all relative overflow-hidden ${
                      isMicOn ? 'border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.45)]' : 'border-cyan-500/30'
                    }`}
                    style={
                      isMicOn
                        ? { transform: `scale(${1 + Math.min(0.28, micLevel / 300)})` }
                        : undefined
                    }
                  >
                    {myAvatarUrl && (
                      <img
                        src={myAvatarUrl}
                        alt={user?.display_name || user?.username || 'You'}
                        className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <User className="w-6 h-6 text-cyan-300" />
                  </div>
                  <span className="text-xs font-bold text-white">أنت ({user?.display_name || user?.username})</span>
                  <span className="text-[10px] text-slate-500 mt-0.5">
                    {isMicOn ? `الميكروفون نشط • مستوى الصوت ${micLevel}%` : 'الكاميرا ومشاركة الشاشة مغلقة'}
                  </span>
                </div>
              )}

              {/* Status badge */}
              <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-mono border border-white/10 text-white z-10">
                <span className={`w-2 h-2 rounded-full ${isMicOn ? 'bg-emerald-400 animate-ping' : 'bg-cyan-400'}`} />
                <span>أنت {isScreenShareOn ? '(مشاركة الشاشة)' : (isCameraOn ? '(الكاميرا)' : '')}</span>
                {isMicOn ? <Mic className="w-3 h-3 text-emerald-400" /> : <MicOff className="w-3 h-3 text-slate-500" />}
              </div>

              {/* Maximize button — always visible on hover if media active */}
              {(isCameraOn || isScreenShareOn) && (
                <button
                  type="button"
                  onClick={() => setTheaterTile('local')}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/80 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-300 border border-white/15 opacity-0 group-hover:opacity-100 transition-all z-10 shadow-lg"
                  title="تكبير بنافذة الشاشة الكاملة (Theater Mode)"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Opponent Player Tile */}
            <div className="relative rounded-xl overflow-hidden bg-[#04060c] border border-white/10 aspect-video flex items-center justify-center shadow-inner group">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                muted={true} // MUST BE MUTED to prevent echo/duplicate sound
                className={`w-full h-full object-cover ${remoteMediaState.isCameraOn || remoteMediaState.isScreenShareOn ? 'block' : 'hidden'}`}
              />

              {(!remoteMediaState.isCameraOn && !remoteMediaState.isScreenShareOn) && (
                <div className="flex flex-col items-center justify-center p-4 text-center">
                  <div className={`w-12 h-12 rounded-full bg-amber-500/10 border flex items-center justify-center mb-2 transition-all relative overflow-hidden ${
                    remoteMediaState.isMicOn ? 'border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)] animate-pulse' : 'border-amber-500/30'
                  }`}>
                    {opponentAvatarUrl && (
                      <img
                        src={opponentAvatarUrl}
                        alt={opponentName}
                        className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <User className="w-6 h-6 text-amber-300" />
                  </div>
                  <span className="text-xs font-bold text-white">{opponentName}</span>
                  <span className="text-[10px] text-slate-500 mt-0.5">
                    {opponent
                      ? (remoteMediaState.isMicOn ? 'يتحدث الآن 🎙️' : 'الكاميرا ومشاركة الشاشة مقفولة')
                      : 'في انتظار دخول الخصم...'}
                  </span>
                </div>
              )}

              {/* Status badge */}
              <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-mono border border-white/10 text-white z-10">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span className="truncate max-w-[90px]">{opponentName}</span>
                {remoteMediaState.isMicOn ? <Volume2 className="w-3 h-3 text-emerald-400 animate-pulse" /> : <VolumeX className="w-3 h-3 text-slate-500" />}
              </div>

              {/* Maximize button for remote */}
              {(remoteMediaState.isCameraOn || remoteMediaState.isScreenShareOn) && (
                <button
                  type="button"
                  onClick={() => setTheaterTile('remote')}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/80 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-white/15 opacity-0 group-hover:opacity-100 transition-all z-10 shadow-lg"
                  title="تكبير بث الخصم / الشاشة بنافذة كاملة (Theater Mode)"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
