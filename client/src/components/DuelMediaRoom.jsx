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
  Sparkles,
  ShieldCheck,
  User,
  X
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
  const [isExpanded, setIsExpanded] = useState(true);
  const [theaterTile, setTheaterTile] = useState(null); // 'local' | 'remote' | null
  const [remoteMediaState, setRemoteMediaState] = useState({
    isCameraOn: false,
    isMicOn: false,
    isScreenShareOn: false
  });
  const [mediaError, setMediaError] = useState(null);

  // LiveKit Refs
  const lkRoomRef = useRef(null);

  // Native WebRTC Fallback Refs
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);      // camera stream
  const localAudioStreamRef = useRef(null); // mic-only stream
  const localScreenStreamRef = useRef(null);

  // Video element refs — in-tile (small)
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  // Theater video refs — rendered via Portal into document.body
  const localTheaterRef = useRef(null);
  const remoteTheaterRef = useRef(null);

  const opponentName = opponent?.display_name || opponent?.username || 'المنافس';

  // Guarantee remote audio element is MUTED whenever opponent's mic is off
  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !remoteMediaState.isMicOn;
      if (remoteMediaState.isMicOn) {
        remoteAudioRef.current.play().catch(() => {});
      }
    }
  }, [remoteMediaState.isMicOn]);

  // ESC key to close theater mode
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setTheaterTile(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // 1. Initialize LiveKit or WebRTC connection on mount
  useEffect(() => {
    let isMounted = true;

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
              if (remoteAudioRef.current) {
                track.attach(remoteAudioRef.current);
                remoteAudioRef.current.muted = !remoteMediaState.isMicOn;
              }
              setRemoteMediaState(prev => ({ ...prev, isMicOn: true }));
            }
          });

          room.on(RoomEvent.TrackUnsubscribed, (track) => {
            track.detach();
            if (track.kind === 'video') {
              setRemoteMediaState(prev => ({ ...prev, isCameraOn: false, isScreenShareOn: false }));
            } else if (track.kind === 'audio') {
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
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    });
    pcRef.current = pc;

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (!remoteStream) return;

      const hasVideo = remoteStream.getVideoTracks().length > 0;
      const hasAudio = remoteStream.getAudioTracks().length > 0;

      if (hasVideo && remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
        setRemoteMediaState(prev => ({ ...prev, isCameraOn: true }));
        if (remoteTheaterRef.current) {
          remoteTheaterRef.current.srcObject = remoteStream;
          remoteTheaterRef.current.play().catch(() => {});
        }
      }
      if (hasAudio && remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.muted = !remoteMediaState.isMicOn;
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('media_signal', {
          roomId: matchId,
          signal: event.candidate,
          type: 'candidate'
        });
      }
    };
  };

  // 3. Socket event listeners
  useEffect(() => {
    const onMediaSignal = async ({ signal, type }) => {
      if (provider !== 'webrtc' || !pcRef.current) return;
      try {
        if (type === 'offer') {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(signal));
          const answer = await pcRef.current.createAnswer();
          await pcRef.current.setLocalDescription(answer);
          socket.emit('media_signal', {
            roomId: matchId,
            signal: answer,
            type: 'answer'
          });
        } else if (type === 'answer') {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(signal));
        } else if (type === 'candidate') {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(signal));
        }
      } catch (e) {
        console.warn('[WebRTC Signal Error]', e);
      }
    };

    const onMediaStateUpdated = ({ userId, isCameraOn: cam, isMicOn: mic, isScreenShareOn: scr }) => {
      if (userId !== user?.id) {
        const nextMic = Boolean(mic);
        setRemoteMediaState({
          isCameraOn: Boolean(cam),
          isMicOn: nextMic,
          isScreenShareOn: Boolean(scr)
        });
        if (remoteAudioRef.current) {
          remoteAudioRef.current.muted = !nextMic;
        }
      }
    };

    socket.on('media_signal', onMediaSignal);
    socket.on('media_state_updated', onMediaStateUpdated);

    return () => {
      socket.off('media_signal', onMediaSignal);
      socket.off('media_state_updated', onMediaStateUpdated);
    };
  }, [matchId, user?.id, provider]);

  // 4. Toggle Camera
  const toggleCamera = async () => {
    setMediaError(null);
    const nextState = !isCameraOn;
    try {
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

          stream.getVideoTracks().forEach(track => {
            if (pcRef.current) {
              const senders = pcRef.current.getSenders();
              const videoSender = senders.find(s => s.track?.kind === 'video');
              if (videoSender) {
                videoSender.replaceTrack(track);
              } else {
                pcRef.current.addTrack(track, stream);
              }
            }
          });

          if (pcRef.current) {
            const offer = await pcRef.current.createOffer();
            await pcRef.current.setLocalDescription(offer);
            socket.emit('media_signal', { roomId: matchId, signal: offer, type: 'offer' });
          }
        } else {
          localStreamRef.current?.getVideoTracks().forEach(track => {
            track.enabled = false;
            track.stop();
            if (pcRef.current) {
              const senders = pcRef.current.getSenders();
              const videoSender = senders.find(s => s.track === track);
              if (videoSender) pcRef.current.removeTrack(videoSender);
            }
          });
          localStreamRef.current = null;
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
      if (provider === 'livekit' && lkRoomRef.current) {
        await lkRoomRef.current.localParticipant.setMicrophoneEnabled(nextState);
      } else {
        if (nextState) {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          localAudioStreamRef.current = audioStream;

          const audioTrack = audioStream.getAudioTracks()[0];
          if (pcRef.current) {
            const senders = pcRef.current.getSenders();
            const audioSender = senders.find(s => s.track?.kind === 'audio');
            if (audioSender) {
              audioSender.replaceTrack(audioTrack);
            } else {
              pcRef.current.addTrack(audioTrack, audioStream);
            }
          }

          if (pcRef.current) {
            const offer = await pcRef.current.createOffer();
            await pcRef.current.setLocalDescription(offer);
            socket.emit('media_signal', { roomId: matchId, signal: offer, type: 'offer' });
          }
        } else {
          localAudioStreamRef.current?.getAudioTracks().forEach(track => {
            track.enabled = false;
            track.stop();
          });
          localAudioStreamRef.current = null;

          if (pcRef.current) {
            const senders = pcRef.current.getSenders();
            const audioSender = senders.find(s => s.track?.kind === 'audio');
            if (audioSender) pcRef.current.removeTrack(audioSender);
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
      setMediaError('تعذر الوصول للميكروفون. تأكد من إعدادات الصوت.');
    }
  };

  // 6. Toggle Screen Sharing
  const toggleScreenShare = async () => {
    setMediaError(null);
    const nextState = !isScreenShareOn;
    try {
      if (nextState) {
        if (provider === 'livekit' && lkRoomRef.current) {
          await lkRoomRef.current.localParticipant.setScreenShareEnabled(true);
        } else {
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

          screenStream.getVideoTracks()[0].onended = () => {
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

          screenStream.getTracks().forEach(track => {
            if (pcRef.current) {
              const senders = pcRef.current.getSenders();
              const existingSender = senders.find(s => s.track?.kind === track.kind);
              if (existingSender) {
                existingSender.replaceTrack(track);
              } else {
                pcRef.current.addTrack(track, screenStream);
              }
            }
          });

          if (pcRef.current) {
            const offer = await pcRef.current.createOffer();
            await pcRef.current.setLocalDescription(offer);
            socket.emit('media_signal', { roomId: matchId, signal: offer, type: 'offer' });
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
          } else if (localVideoRef.current) {
            localVideoRef.current.srcObject = null;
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

        {/* Header bar */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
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
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Mic Button */}
            <button
              onClick={toggleMicrophone}
              title={isMicOn ? 'كتم الميكروفون' : 'تشغيل الميكروفون'}
              className={`p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border shadow-sm ${
                isMicOn
                  ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-800/80 border-white/10 text-slate-400 hover:text-white hover:bg-slate-700/80'
              }`}
            >
              {isMicOn ? <Mic className="w-4 h-4 text-emerald-400" /> : <MicOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{isMicOn ? 'المايك شغال' : 'تشغيل المايك'}</span>
            </button>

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
                  <div className={`w-12 h-12 rounded-full bg-cyan-500/10 border flex items-center justify-center mb-2 transition-all ${
                    isMicOn ? 'border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)] animate-pulse' : 'border-cyan-500/30'
                  }`}>
                    <User className="w-6 h-6 text-cyan-300" />
                  </div>
                  <span className="text-xs font-bold text-white">أنت ({user?.display_name || user?.username})</span>
                  <span className="text-[10px] text-slate-500 mt-0.5">الكاميرا ومشاركة الشاشة مغلقة</span>
                </div>
              )}

              {/* Status badge */}
              <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-mono border border-white/10 text-white z-10">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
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
                  <div className={`w-12 h-12 rounded-full bg-amber-500/10 border flex items-center justify-center mb-2 transition-all ${
                    remoteMediaState.isMicOn ? 'border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)] animate-pulse' : 'border-amber-500/30'
                  }`}>
                    <User className="w-6 h-6 text-amber-300" />
                  </div>
                  <span className="text-xs font-bold text-white">{opponentName}</span>
                  <span className="text-[10px] text-slate-500 mt-0.5">
                    {opponent ? 'الكاميرا ومشاركة الشاشة مقفولة' : 'في انتظار دخول الخصم...'}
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
