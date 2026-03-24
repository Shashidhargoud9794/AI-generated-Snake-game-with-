import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, SkipForward, SkipBack, Volume2, VolumeX, Terminal, Cpu, AlertTriangle, RefreshCw } from 'lucide-react';

// --- Constants ---
const GRID_SIZE = 20;
const CELL_SIZE = 20;
const GAME_SPEED = 70; // ms per frame

const TRACKS = [
  { id: 1, title: "SECTOR_01_NOISE", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
  { id: 2, title: "CORRUPT_DATA_STREAM", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3" },
  { id: 3, title: "VOID_RESONANCE", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3" },
];

type Point = { x: number; y: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };

// --- Helper Functions ---
const generateFood = (snakeSet: Set<string>): Point => {
  if (snakeSet.size >= GRID_SIZE * GRID_SIZE) return { x: -1, y: -1 };
  let newFood: Point;
  while (true) {
    newFood = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
    if (!snakeSet.has(`${newFood.x},${newFood.y}`)) {
      break;
    }
  }
  return newFood;
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // --- Decoupled Game State ---
  const gameState = useRef({
    snake: [{ x: 10, y: 10 }],
    snakeSet: new Set(['10,10']),
    direction: { x: 0, y: -1 },
    inputQueue: [] as Point[],
    food: { x: 5, y: 5 },
    score: 0,
    gameOver: false,
    isGameStarted: false,
    screenShake: 0,
    particles: [] as Particle[]
  });

  const [, setRenderTick] = useState(0);
  const [highScore, setHighScore] = useState(0);

  const requestRef = useRef<number>(undefined);
  const lastTimeRef = useRef<number>(0);
  const accumulatorRef = useRef<number>(0);

  // --- Music State ---
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [isMuted, setIsMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const spawnParticles = (x: number, y: number, color: string) => {
    const state = gameState.current;
    for (let i = 0; i < 15; i++) {
      state.particles.push({
        x: x * CELL_SIZE + CELL_SIZE / 2,
        y: y * CELL_SIZE + CELL_SIZE / 2,
        vx: (Math.random() - 0.5) * 12,
        vy: (Math.random() - 0.5) * 12,
        life: 1,
        color
      });
    }
  };

  const resetGame = useCallback(() => {
    const initialState = {
      snake: [{ x: 10, y: 10 }],
      snakeSet: new Set(['10,10']),
      direction: { x: 0, y: -1 },
      inputQueue: [],
      food: { x: 5, y: 5 },
      score: 0,
      gameOver: false,
      isGameStarted: true,
      screenShake: 0,
      particles: []
    };
    initialState.food = generateFood(initialState.snakeSet);
    gameState.current = initialState;

    lastTimeRef.current = performance.now();
    accumulatorRef.current = 0;
    setRenderTick(t => t + 1);
  }, []);

  const updateGameLogic = useCallback(() => {
    const state = gameState.current;
    if (!state.isGameStarted || state.gameOver) return;

    if (state.inputQueue.length > 0) {
      state.direction = state.inputQueue.shift()!;
    }

    const head = { ...state.snake[0] };
    head.x += state.direction.x;
    head.y += state.direction.y;

    let collision = false;

    if (head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE) {
      collision = true;
    }

    const headKey = `${head.x},${head.y}`;
    const tail = state.snake[state.snake.length - 1];
    const isTail = head.x === tail.x && head.y === tail.y;

    if (!collision && state.snakeSet.has(headKey) && !isTail) {
      collision = true;
    }

    if (collision) {
      state.gameOver = true;
      state.screenShake = 25; // Massive shake on death
      spawnParticles(state.snake[0].x, state.snake[0].y, '#00ffff');
      setRenderTick(t => t + 1);
      return;
    }

    state.snake.unshift(head);
    state.snakeSet.add(headKey);

    if (head.x === state.food.x && head.y === state.food.y) {
      state.score += 10;
      setHighScore(prev => Math.max(prev, state.score));
      state.screenShake = 8; // Small shake on eat
      spawnParticles(state.food.x, state.food.y, '#ff00ff');
      state.food = generateFood(state.snakeSet);
      setRenderTick(t => t + 1); // Update score UI
    } else {
      const popped = state.snake.pop()!;
      if (popped.x !== head.x || popped.y !== head.y) {
        state.snakeSet.delete(`${popped.x},${popped.y}`);
      }
    }
  }, []);

  const renderCanvas = useCallback((ctx: CanvasRenderingContext2D) => {
    const state = gameState.current;
    const width = GRID_SIZE * CELL_SIZE;
    const height = GRID_SIZE * CELL_SIZE;

    ctx.save();

    // Screen Tear / Glitch Offset
    if (Math.random() > 0.97) {
      ctx.translate((Math.random() - 0.5) * 8, 0);
    }

    // Screen Shake
    if (state.screenShake > 0) {
      ctx.translate((Math.random() - 0.5) * state.screenShake, (Math.random() - 0.5) * state.screenShake);
      state.screenShake *= 0.85;
      if (state.screenShake < 0.5) state.screenShake = 0;
    }

    // Clear with trail effect
    ctx.fillStyle = 'rgba(5, 5, 5, 0.4)';
    ctx.fillRect(0, 0, width, height);

    // Draw Grid (Subtle)
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= width; i += CELL_SIZE) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(width, i); ctx.stroke();
    }

    if (state.isGameStarted) {
      // Draw Food (Magenta)
      ctx.fillStyle = '#ff00ff';
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#ff00ff';
      // Glitchy food size
      const foodSize = CELL_SIZE - 2 + (Math.random() > 0.9 ? Math.random() * 4 : 0);
      ctx.fillRect(state.food.x * CELL_SIZE + 1, state.food.y * CELL_SIZE + 1, foodSize, foodSize);

      // Draw Snake (Cyan)
      ctx.fillStyle = '#00ffff';
      ctx.shadowColor = '#00ffff';
      state.snake.forEach((segment, i) => {
        ctx.shadowBlur = i === 0 ? 20 : 5;
        let xOffset = 0;
        if (Math.random() > 0.98) xOffset = (Math.random() - 0.5) * 6; // Random segment glitch
        ctx.fillRect(segment.x * CELL_SIZE + 1 + xOffset, segment.y * CELL_SIZE + 1, CELL_SIZE - 2, CELL_SIZE - 2);
      });
    }

    // Draw Particles
    ctx.shadowBlur = 10;
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillRect(p.x, p.y, 4 + Math.random()*2, 4 + Math.random()*2);
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.05;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }, []);

  const gameLoop = useCallback((time: number) => {
    if (!lastTimeRef.current) lastTimeRef.current = time;
    const deltaTime = time - lastTimeRef.current;
    lastTimeRef.current = time;

    const state = gameState.current;

    if (state.isGameStarted && !state.gameOver) {
      accumulatorRef.current += deltaTime;
      while (accumulatorRef.current >= GAME_SPEED) {
        updateGameLogic();
        accumulatorRef.current -= GAME_SPEED;
      }
    }

    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) renderCanvas(ctx);
    }

    requestRef.current = requestAnimationFrame(gameLoop);
  }, [updateGameLogic, renderCanvas]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(gameLoop);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [gameLoop]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const state = gameState.current;

      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
        e.preventDefault();
      }

      if (!state.isGameStarted && e.key === ' ') {
         resetGame();
         return;
      }

      if (state.gameOver && e.key === ' ') {
        resetGame();
        return;
      }

      const lastInput = state.inputQueue.length > 0
        ? state.inputQueue[state.inputQueue.length - 1]
        : state.direction;

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          if (lastInput.y !== 1) state.inputQueue.push({ x: 0, y: -1 });
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          if (lastInput.y !== -1) state.inputQueue.push({ x: 0, y: 1 });
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          if (lastInput.x !== 1) state.inputQueue.push({ x: -1, y: 0 });
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          if (lastInput.x !== -1) state.inputQueue.push({ x: 1, y: 0 });
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [resetGame]);

  // --- Music Logic ---
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  useEffect(() => {
    if (isPlaying) {
      audioRef.current?.play().catch(e => console.error("Audio play error:", e));
    } else {
      audioRef.current?.pause();
    }
  }, [isPlaying, currentTrackIndex]);

  const togglePlay = () => setIsPlaying(!isPlaying);
  const nextTrack = () => { setCurrentTrackIndex((prev) => (prev + 1) % TRACKS.length); setIsPlaying(true); };
  const prevTrack = () => { setCurrentTrackIndex((prev) => (prev - 1 + TRACKS.length) % TRACKS.length); setIsPlaying(true); };
  const handleTrackEnd = () => { nextTrack(); };

  const { score, gameOver, isGameStarted } = gameState.current;

  return (
    <div className="min-h-screen bg-[#050505] text-[#00ffff] font-digital flex flex-col items-center justify-center p-4 screen-tear relative selection:bg-[#ff00ff]/30">
      <div className="static-noise"></div>
      <div className="scanlines"></div>

      {/* Header */}
      <header className="mb-8 text-center z-10">
        <h1 
          className="text-6xl font-black tracking-tighter text-[#ff00ff] drop-shadow-[0_0_10px_rgba(255,0,255,0.8)] glitch-text"
          data-text="SYS.SNAKE_PROTOCOL"
        >
          SYS.SNAKE_PROTOCOL
        </h1>
        <p className="text-[#00ffff] tracking-widest text-lg mt-2 font-bold drop-shadow-[0_0_5px_rgba(0,255,255,0.8)]">
          // TERMINAL_OVERRIDE_ACTIVE
        </p>
      </header>

      <div className="flex flex-col lg:flex-row gap-8 items-center lg:items-start z-10 w-full max-w-6xl justify-center">
        
        {/* Left Panel: Score & Stats */}
        <div className="flex flex-col gap-6 w-full lg:w-64 order-2 lg:order-1">
          <div className="bg-black border-2 border-[#00ffff] p-6 shadow-[0_0_15px_rgba(0,255,255,0.3)] relative">
            <div className="absolute top-0 left-0 w-2 h-2 bg-[#00ffff]"></div>
            <div className="absolute bottom-0 right-0 w-2 h-2 bg-[#00ffff]"></div>
            
            <div className="flex items-center gap-3 mb-2">
              <Terminal className="w-6 h-6 text-[#ff00ff]" />
              <h2 className="text-xl font-bold text-[#ff00ff] tracking-wider">DATA_EXTRACTED</h2>
            </div>
            <div 
              className="text-7xl font-black text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.8)] glitch-text tracking-widest mt-2"
              data-text={score.toString().padStart(4, '0')}
            >
              {score.toString().padStart(4, '0')}
            </div>
            
            <div className="mt-6 pt-6 border-t-2 border-[#00ffff]/30">
              <p className="text-sm text-[#00ffff]/60 tracking-widest mb-1">MAX_CORRUPTION</p>
              <p className="text-3xl font-bold text-[#ff00ff] drop-shadow-[0_0_8px_rgba(255,0,255,0.5)]">{highScore.toString().padStart(4, '0')}</p>
            </div>
          </div>

          {/* Instructions */}
          <div className="bg-black border-2 border-[#ff00ff] p-6 shadow-[0_0_15px_rgba(255,0,255,0.2)] relative">
            <div className="absolute top-0 right-0 w-2 h-2 bg-[#ff00ff]"></div>
            <div className="absolute bottom-0 left-0 w-2 h-2 bg-[#ff00ff]"></div>
            
            <h3 className="text-lg font-bold text-[#00ffff] tracking-wider mb-3 flex items-center gap-2">
              <Cpu className="w-5 h-5" /> INPUT_PARAMS
            </h3>
            <ul className="text-lg text-gray-300 space-y-2">
              <li><span className="text-[#ff00ff] font-bold">W A S D</span> / <span className="text-[#ff00ff] font-bold">ARROWS</span> : NAVIGATE</li>
              <li><span className="text-[#ff00ff] font-bold">SPACE</span> : EXECUTE</li>
            </ul>
          </div>
        </div>

        {/* Center Panel: Game Board (CANVAS) */}
        <div className="order-1 lg:order-2 relative group">
          <div className="absolute -inset-2 bg-gradient-to-r from-[#00ffff] to-[#ff00ff] blur opacity-30 group-hover:opacity-60 transition duration-500"></div>
          <div className="relative bg-black border-4 border-[#00ffff] shadow-[0_0_30px_rgba(0,255,255,0.4)] p-1">
            <canvas
              ref={canvasRef}
              width={GRID_SIZE * CELL_SIZE}
              height={GRID_SIZE * CELL_SIZE}
              className="block bg-[#050505]"
            />

            {/* Overlays */}
            {!isGameStarted && !gameOver && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-20">
                <button 
                  onClick={resetGame}
                  className="px-8 py-4 bg-black border-2 border-[#ff00ff] text-[#ff00ff] text-2xl font-bold tracking-widest hover:bg-[#ff00ff] hover:text-black transition-colors shadow-[0_0_15px_rgba(255,0,255,0.5)] cursor-pointer"
                >
                  EXECUTE_SEQUENCE()
                </button>
              </div>
            )}

            {gameOver && (
              <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center z-20">
                <AlertTriangle className="w-16 h-16 text-[#ff00ff] mb-4 animate-pulse" />
                <h2 
                  className="text-6xl font-black text-[#ff00ff] mb-2 drop-shadow-[0_0_15px_rgba(255,0,255,0.8)] glitch-text tracking-widest"
                  data-text="SYSTEM_FAILURE"
                >
                  SYSTEM_FAILURE
                </h2>
                <p className="text-[#00ffff] text-2xl mb-8">FINAL_DUMP: {score}</p>
                <button 
                  onClick={resetGame}
                  className="flex items-center gap-3 px-8 py-4 bg-black border-2 border-[#00ffff] text-[#00ffff] text-xl font-bold tracking-widest hover:bg-[#00ffff] hover:text-black transition-colors shadow-[0_0_15px_rgba(0,255,255,0.5)] cursor-pointer"
                >
                  <RefreshCw className="w-6 h-6" /> REBOOT_SYSTEM
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Music Player */}
        <div className="w-full lg:w-80 order-3 bg-black border-2 border-[#00ffff] p-6 shadow-[0_0_15px_rgba(0,255,255,0.3)] flex flex-col relative">
          <div className="absolute top-0 left-0 w-full h-1 bg-[#ff00ff]"></div>
          
          <div className="flex items-center gap-3 mb-6 pb-4 border-b-2 border-[#00ffff]/30">
            <Terminal className="w-6 h-6 text-[#ff00ff]" />
            <h2 className="text-xl font-bold text-[#ff00ff] tracking-wider">AUDIO_STREAM</h2>
          </div>

          {/* Track Info */}
          <div className="mb-8 text-center">
            <div className="relative w-full h-16 mb-4 border-2 border-[#ff00ff] bg-[#050505] flex items-center justify-center overflow-hidden">
              <div className={`absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQiPgo8cmVjdCB3aWR0aD0iNCIgaGVpZ2h0PSI0IiBmaWxsPSIjMDAwIiAvPgo8cmVjdCB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjMGZmIiAvPgo8L3N2Zz4=')] opacity-30 ${isPlaying ? 'animate-pulse' : ''}`}></div>
              <div className={`h-2 bg-[#00ffff] absolute left-0 top-1/2 -translate-y-1/2 transition-all duration-100 ${isPlaying ? 'w-full' : 'w-0'}`} style={{boxShadow: '0 0 10px #00ffff'}}></div>
            </div>
            <h3 className="text-2xl font-bold text-white truncate px-2 drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]">
              {TRACKS[currentTrackIndex].title}
            </h3>
            <p className="text-lg text-[#ff00ff] mt-1 tracking-widest">STATUS: {isPlaying ? 'ACTIVE' : 'IDLE'}</p>
          </div>

          {/* Controls */}
          <div className="flex items-center justify-center gap-6 mb-8">
            <button onClick={prevTrack} className="p-2 text-[#00ffff] hover:text-[#ff00ff] hover:scale-110 transition-all cursor-pointer">
              <SkipBack className="w-8 h-8" />
            </button>
            <button onClick={togglePlay} className="p-4 bg-black border-2 border-[#ff00ff] text-[#ff00ff] hover:bg-[#ff00ff] hover:text-black transition-all shadow-[0_0_15px_rgba(255,0,255,0.5)] cursor-pointer">
              {isPlaying ? <Pause className="w-10 h-10 fill-current" /> : <Play className="w-10 h-10 fill-current" />}
            </button>
            <button onClick={nextTrack} className="p-2 text-[#00ffff] hover:text-[#ff00ff] hover:scale-110 transition-all cursor-pointer">
              <SkipForward className="w-8 h-8" />
            </button>
          </div>

          {/* Volume */}
          <div className="flex items-center gap-4 mt-auto pt-4 border-t-2 border-[#00ffff]/30">
            <button onClick={() => setIsMuted(!isMuted)} className="text-[#ff00ff] hover:text-[#00ffff] transition-colors cursor-pointer">
              {isMuted || volume === 0 ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
            </button>
            <input 
              type="range" min="0" max="1" step="0.01" 
              value={isMuted ? 0 : volume}
              onChange={(e) => { setVolume(parseFloat(e.target.value)); if (isMuted) setIsMuted(false); }}
              className="w-full h-2 bg-black border border-[#00ffff] appearance-none cursor-pointer accent-[#ff00ff]"
            />
          </div>

          <audio ref={audioRef} src={TRACKS[currentTrackIndex].url} onEnded={handleTrackEnd} preload="auto" />
        </div>

      </div>
    </div>
  );
}
