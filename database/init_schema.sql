-- =============================================================================
-- 3adela Platform (عديلة) - Database Initialization & Schema Script
-- Subject: Software Engineering for Cloud Applications (AASTMT)
-- Technology Stack: MySQL 8.0+ (Local / Amazon RDS)
-- Version: 1.0.0
-- Description: Complete schema for 1v1 CP Duels, Challonge-style Tournaments,
--              Gamification (XP, Levels, Avatars, Quests), and AWS Cloud integration.
-- =============================================================================

DROP DATABASE IF EXISTS 3adela_db;
CREATE DATABASE 3adela_db 
    CHARACTER SET utf8mb4 
    COLLATE utf8mb4_unicode_ci;

USE 3adela_db;

SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- 1. USERS & AUTHENTICATION TABLE
-- Stores user accounts, Codeforces link info, RPG progression (XP, Level, Coins)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS users;
CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    
    -- Codeforces Integration
    cf_handle VARCHAR(50) UNIQUE DEFAULT NULL,
    cf_verified BOOLEAN DEFAULT FALSE,
    cf_rating INT DEFAULT 0,
    cf_max_rating INT DEFAULT 0,
    cf_rank_title VARCHAR(50) DEFAULT 'Unrated',
    
    -- Internal 3adela Duel Rating & RPG Progression
    duel_rating INT DEFAULT 1200,
    peak_duel_rating INT DEFAULT 1200,
    ranked_points INT DEFAULT 0,
    ranked_wins INT DEFAULT 0,
    ranked_losses INT DEFAULT 0,
    xp BIGINT UNSIGNED DEFAULT 0,
    level INT UNSIGNED DEFAULT 1,
    coins INT UNSIGNED DEFAULT 100,
    streak_days INT UNSIGNED DEFAULT 0,
    last_active_date DATE DEFAULT NULL,
    is_streak_frozen BOOLEAN DEFAULT FALSE,
    
    -- Profile & Customization
    avatar_url VARCHAR(255) DEFAULT '/avatars/default_warrior.png',
    frame_url VARCHAR(255) DEFAULT NULL,
    country VARCHAR(10) DEFAULT 'EG',
    bio TEXT DEFAULT NULL,
    role ENUM('player', 'organizer', 'admin') DEFAULT 'player',
    status ENUM('active', 'suspended', 'banned') DEFAULT 'active',
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    INDEX idx_user_duel_rating (duel_rating DESC),
    INDEX idx_user_cf_handle (cf_handle),
    INDEX idx_user_xp (xp DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. CODEFORCES VERIFICATION CHALLENGES
-- Verification flow: Player submits Compile Error (CE) on specific problem
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS cf_verifications;
CREATE TABLE cf_verifications (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    cf_handle VARCHAR(50) NOT NULL,
    challenge_problem_id VARCHAR(50) NOT NULL,
    verification_code VARCHAR(32) NOT NULL,
    status ENUM('pending', 'verified', 'expired', 'failed') DEFAULT 'pending',
    expires_at TIMESTAMP NOT NULL,
    verified_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_cf_verification_status (status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. TEAMS & MEMBERS (ICPC Style 3-person teams)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS teams;
CREATE TABLE teams (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    tag VARCHAR(10) NOT NULL UNIQUE,
    description TEXT,
    logo_url VARCHAR(255) DEFAULT '/teams/default_shield.png',
    leader_id BIGINT UNSIGNED NOT NULL,
    team_rating INT DEFAULT 1200,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS team_members;
CREATE TABLE team_members (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    role ENUM('leader', 'member', 'substitute') DEFAULT 'member',
    topic_specialty VARCHAR(50) DEFAULT 'Generalist', -- DP, Graphs, Math, Data Structures
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY uq_team_user (team_id, user_id),
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 4. TOURNAMENTS (Challonge-style Module)
-- Supports Knockout (Single/Double Elimination), Round Robin, League
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS tournaments;
CREATE TABLE tournaments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(120) NOT NULL UNIQUE,
    invite_code VARCHAR(32) UNIQUE DEFAULT NULL,
    spectator_code VARCHAR(32) UNIQUE DEFAULT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    banner_url VARCHAR(255) DEFAULT '/tournaments/default_banner.jpg',
    organizer_id BIGINT UNSIGNED NOT NULL,
    
    -- Format & Configuration
    format ENUM('single_elimination', 'double_elimination', 'round_robin', 'league') NOT NULL DEFAULT 'single_elimination',
    field_size INT UNSIGNED NOT NULL DEFAULT 8, -- 8, 16, 32, 64
    problem_count INT UNSIGNED DEFAULT 3,
    problem_tags JSON DEFAULT NULL,
    problems JSON DEFAULT NULL,
    visibility ENUM('public', 'invite_only', 'private') DEFAULT 'public',
    is_ranked BOOLEAN DEFAULT TRUE,
    
    -- Match Rules within Tournament
    min_rating INT DEFAULT NULL,
    max_rating INT DEFAULT NULL,
    problem_min_rating INT DEFAULT 800,
    problem_max_rating INT DEFAULT 1600,
    match_duration_minutes INT DEFAULT 30,
    series_length ENUM('bo1', 'bo3', 'bo5') DEFAULT 'bo1',
    final_series_length ENUM('bo1', 'bo3', 'bo5') DEFAULT 'bo3',
    fair_round_mode BOOLEAN DEFAULT TRUE,
    
    -- Lifecycle: Draft -> Registration Open -> Seeding -> In Progress -> Completed
    status ENUM('draft', 'registration_open', 'seeding', 'in_progress', 'completed', 'cancelled') DEFAULT 'draft',
    start_time TIMESTAMP NULL DEFAULT NULL,
    registration_deadline TIMESTAMP NULL DEFAULT NULL,
    stream_url VARCHAR(255) DEFAULT NULL,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    FOREIGN KEY (organizer_id) REFERENCES users(id) ON DELETE RESTRICT,
    INDEX idx_tournament_status (status),
    INDEX idx_tournament_start (start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. TOURNAMENT PARTICIPANTS & SEEDING
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS tournament_spectators;
CREATE TABLE tournament_spectators (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tournament_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_tourney_spec (tournament_id, user_id),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS tournament_participants;
CREATE TABLE tournament_participants (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tournament_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    seed INT UNSIGNED DEFAULT NULL,
    status ENUM('registered', 'checked_in', 'withdrawn', 'eliminated', 'champion') DEFAULT 'registered',
    final_place INT UNSIGNED DEFAULT NULL,
    tournament_points INT UNSIGNED DEFAULT 0,
    registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY uq_tourney_participant (tournament_id, user_id),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_tourney_seed (tournament_id, seed)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 6. TOURNAMENT ROUNDS & BRACKET MATCHES
-- Powers the interactive visual bracket tree (Round of 32, 16, QF, SF, Final)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS tournament_rounds;
CREATE TABLE tournament_rounds (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tournament_id BIGINT UNSIGNED NOT NULL,
    round_number INT UNSIGNED NOT NULL,
    round_name VARCHAR(50) NOT NULL, -- 'Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'
    bracket_side ENUM('winners', 'losers', 'group', 'final') DEFAULT 'winners',
    is_completed BOOLEAN DEFAULT FALSE,
    
    UNIQUE KEY uq_tourney_round (tournament_id, round_number, bracket_side),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS tournament_matches;
CREATE TABLE tournament_matches (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tournament_id BIGINT UNSIGNED NOT NULL,
    round_id BIGINT UNSIGNED NOT NULL,
    slot_number INT UNSIGNED NOT NULL,
    
    player1_id BIGINT UNSIGNED DEFAULT NULL,
    player2_id BIGINT UNSIGNED DEFAULT NULL,
    score1 INT UNSIGNED DEFAULT 0,
    score2 INT UNSIGNED DEFAULT 0,
    winner_id BIGINT UNSIGNED DEFAULT NULL,
    duel_id BIGINT UNSIGNED DEFAULT NULL,
    problems JSON DEFAULT NULL,
    
    -- Bracket Progression Links
    next_match_id BIGINT UNSIGNED DEFAULT NULL,
    loser_next_match_id BIGINT UNSIGNED DEFAULT NULL,
    
    status ENUM('pending', 'ready', 'live', 'completed', 'walkover', 'disputed') DEFAULT 'pending',
    scheduled_at TIMESTAMP NULL DEFAULT NULL,
    stream_url VARCHAR(255) DEFAULT NULL,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY (round_id) REFERENCES tournament_rounds(id) ON DELETE CASCADE,
    FOREIGN KEY (player1_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (player2_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (winner_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (next_match_id) REFERENCES tournament_matches(id) ON DELETE SET NULL,
    FOREIGN KEY (loser_next_match_id) REFERENCES tournament_matches(id) ON DELETE SET NULL,
    INDEX idx_tm_tourney_status (tournament_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 7. MATCHES / DUELS (1v1 Live Battles)
-- Real-time duel sessions executed standalone or as part of a tournament match
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS matches;
CREATE TABLE matches (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    room_code VARCHAR(20) NOT NULL UNIQUE,
    tournament_match_id BIGINT UNSIGNED DEFAULT NULL,
    
    player1_id BIGINT UNSIGNED NOT NULL,
    player2_id BIGINT UNSIGNED DEFAULT NULL,
    
    -- Problem Selected from Codeforces
    cf_contest_id INT NOT NULL,
    cf_index VARCHAR(10) NOT NULL,
    problem_name VARCHAR(150) NOT NULL,
    problem_rating INT DEFAULT 800,
    problem_tags JSON DEFAULT NULL,
    problem_url VARCHAR(255) NOT NULL,
    
    -- Settings & Timer
    format ENUM('speed_race', 'lockout', 'best_of_x') DEFAULT 'speed_race',
    duration_seconds INT DEFAULT 1800, -- 30 minutes
    start_time TIMESTAMP NULL DEFAULT NULL,
    end_time TIMESTAMP NULL DEFAULT NULL,
    p1_ready BOOLEAN DEFAULT FALSE,
    p2_ready BOOLEAN DEFAULT FALSE,
    
    -- Outcome
    winner_id BIGINT UNSIGNED DEFAULT NULL,
    result ENUM('in_progress', 'win_p1', 'win_p2', 'draw', 'forfeit_p1', 'forfeit_p2', 'cancelled') DEFAULT 'in_progress',
    is_ranked BOOLEAN DEFAULT TRUE,
    player1_rating_delta INT DEFAULT 0,
    player2_rating_delta INT DEFAULT 0,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    FOREIGN KEY (tournament_match_id) REFERENCES tournament_matches(id) ON DELETE SET NULL,
    FOREIGN KEY (player1_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (player2_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (winner_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_match_room_code (room_code),
    INDEX idx_match_players (player1_id, player2_id),
    INDEX idx_match_result (result)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 8. CODEFORCES SUBMISSIONS TRACKER
-- Polled directly from Codeforces API during active matches
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS submissions;
CREATE TABLE submissions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    match_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    cf_submission_id BIGINT UNSIGNED NOT NULL,
    problem_name VARCHAR(150) NOT NULL,
    verdict ENUM('TESTING', 'OK', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'OTHER') NOT NULL,
    passed_test_count INT DEFAULT 0,
    time_consumed_ms INT DEFAULT 0,
    memory_consumed_bytes BIGINT DEFAULT 0,
    submitted_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY uq_cf_submission (cf_submission_id),
    FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_sub_match_verdict (match_id, verdict)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 8b. DUEL CHAT MESSAGES (Persistent Room Chat)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS duel_messages;
CREATE TABLE duel_messages (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    match_id BIGINT UNSIGNED NOT NULL,
    sender_id BIGINT UNSIGNED DEFAULT NULL,
    sender_name VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    INDEX idx_msg_match (match_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 9. RATING HISTORY (Elo Audit Log)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS rating_history;
CREATE TABLE rating_history (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    match_id BIGINT UNSIGNED DEFAULT NULL,
    old_rating INT NOT NULL,
    new_rating INT NOT NULL,
    change_delta INT GENERATED ALWAYS AS (new_rating - old_rating) STORED,
    reason VARCHAR(100) DEFAULT '1v1 Duel Outcome',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE SET NULL,
    INDEX idx_rh_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 10. LEAGUE & ROUND ROBIN STANDINGS
-- Standings table (Played, Won, Drawn, Lost, Points, Score Difference)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS tournament_standings;
CREATE TABLE tournament_standings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tournament_id BIGINT UNSIGNED NOT NULL,
    participant_id BIGINT UNSIGNED NOT NULL,
    played INT UNSIGNED DEFAULT 0,
    wins INT UNSIGNED DEFAULT 0,
    draws INT UNSIGNED DEFAULT 0,
    losses INT UNSIGNED DEFAULT 0,
    points INT UNSIGNED DEFAULT 0,
    problem_difference INT DEFAULT 0,
    tiebreak_score DECIMAL(8,2) DEFAULT 0.00,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    UNIQUE KEY uq_standing_entry (tournament_id, participant_id),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES tournament_participants(id) ON DELETE CASCADE,
    INDEX idx_standings_points (tournament_id, points DESC, problem_difference DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 11. TOURNAMENT DISPUTES & RESOLUTION
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS tournament_disputes;
CREATE TABLE tournament_disputes (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tournament_match_id BIGINT UNSIGNED NOT NULL,
    raised_by BIGINT UNSIGNED NOT NULL,
    reason TEXT NOT NULL,
    status ENUM('open', 'under_review', 'resolved', 'dismissed') DEFAULT 'open',
    resolution_notes TEXT DEFAULT NULL,
    resolved_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP NULL DEFAULT NULL,
    
    FOREIGN KEY (tournament_match_id) REFERENCES tournament_matches(id) ON DELETE CASCADE,
    FOREIGN KEY (raised_by) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 12. GAMIFICATION: BADGES & USER REWARDS
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS badges;
CREATE TABLE badges (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    icon_url VARCHAR(255) NOT NULL,
    category ENUM('duel', 'streak', 'tournament', 'topic', 'special') DEFAULT 'duel',
    xp_reward INT UNSIGNED DEFAULT 50,
    coins_reward INT UNSIGNED DEFAULT 25,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS user_badges;
CREATE TABLE user_badges (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    badge_id BIGINT UNSIGNED NOT NULL,
    awarded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY uq_user_badge (user_id, badge_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (badge_id) REFERENCES badges(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 13. GAMIFICATION: AVATAR SHOP & INVENTORY (Cosmetics)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS avatar_items;
CREATE TABLE avatar_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    item_type ENUM('avatar', 'frame', 'banner', 'title', 'badge_flair') NOT NULL,
    rarity ENUM('common', 'rare', 'epic', 'legendary') DEFAULT 'common',
    price_coins INT UNSIGNED DEFAULT 100,
    required_level INT UNSIGNED DEFAULT 1,
    image_url VARCHAR(255) NOT NULL,
    is_available BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS user_inventory;
CREATE TABLE user_inventory (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    item_id BIGINT UNSIGNED NOT NULL,
    is_equipped BOOLEAN DEFAULT FALSE,
    acquired_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY uq_user_item (user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES avatar_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 14. GAMIFICATION: DAILY & WEEKLY QUESTS
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS daily_quests;
CREATE TABLE daily_quests (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    quest_type ENUM('win_duels', 'solve_dp', 'solve_graphs', 'streak_check', 'play_tournament') NOT NULL,
    target_count INT UNSIGNED DEFAULT 1,
    xp_reward INT UNSIGNED DEFAULT 100,
    coins_reward INT UNSIGNED DEFAULT 50,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS user_quests;
CREATE TABLE user_quests (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    quest_id BIGINT UNSIGNED NOT NULL,
    current_progress INT UNSIGNED DEFAULT 0,
    is_completed BOOLEAN DEFAULT FALSE,
    is_reward_claimed BOOLEAN DEFAULT FALSE,
    assigned_date DATE NOT NULL,
    completed_at TIMESTAMP NULL DEFAULT NULL,
    
    UNIQUE KEY uq_user_quest_day (user_id, quest_id, assigned_date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (quest_id) REFERENCES daily_quests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 15. NOTIFICATIONS & IN-APP ALERTS
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS notifications;
CREATE TABLE notifications (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    type ENUM('duel_invite', 'match_ready', 'tournament_update', 'quest_completed', 'badge_unlocked', 'system') NOT NULL,
    title VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    payload_json JSON DEFAULT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_unread (user_id, is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 16. AUDIT LOGS (ADMIN & COMPLIANCE)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS admin_logs;
CREATE TABLE admin_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    admin_id BIGINT UNSIGNED NOT NULL,
    action VARCHAR(80) NOT NULL,
    target_type VARCHAR(50) NOT NULL,
    target_id BIGINT UNSIGNED NOT NULL,
    reason TEXT,
    ip_address VARCHAR(45) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT,
    INDEX idx_admin_log_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- =============================================================================
-- SEED DATA (بيانات تجريبية أولية للتشغيل الفوري)
-- =============================================================================

-- 1. Insert Initial Users (Pass hash placeholder: 'hashed_password_123')
INSERT INTO users (id, username, email, password_hash, display_name, cf_handle, cf_verified, cf_rating, cf_rank_title, duel_rating, xp, level, coins, streak_days, role, country) VALUES
(1, 'alex_hunter', 'alex@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Alex The Legend', 'tourist', TRUE, 3750, 'Legendary Grandmaster', 2450, 12450, 28, 1420, 14, 'player', 'EG'),
(2, 'nour_cp', 'nour@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Nour Eldin', 'Errichto', TRUE, 3050, 'International Grandmaster', 2180, 8900, 22, 950, 9, 'player', 'EG'),
(3, 'kareem_matrix', 'kareem@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Kareem Dev', 'Um_nik', TRUE, 2900, 'Grandmaster', 1950, 6200, 18, 540, 5, 'player', 'EG'),
(4, 'amr_admin', 'amr@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Amr Admin', 'amr_cf', TRUE, 1800, 'Expert', 1600, 5000, 15, 300, 3, 'admin', 'EG'),
(5, 'ziad_algo', 'ziad@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Ziad Algo', 'Petr', TRUE, 3100, 'International Grandmaster', 2240, 11200, 26, 1200, 12, 'player', 'EG'),
(6, 'omar_speed', 'omar@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Omar Rapid', 'Benq', TRUE, 3400, 'Legendary Grandmaster', 2390, 13100, 30, 1800, 21, 'player', 'EG'),
(7, 'youssef_dp', 'youssef@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Youssef DP', 'ecnerwala', TRUE, 3200, 'Legendary Grandmaster', 2110, 7800, 19, 720, 7, 'player', 'EG'),
(8, 'tariq_challenger', 'tariq@3adela.cloud', '$2a$10$wKz0bB4171w/gG8X01K3reG3f.i3Y6w5l9aFk2E1o9L9z8Yp8zQce', 'Tariq Challenger', 'Radewoosh', TRUE, 3350, 'Legendary Grandmaster', 2310, 10500, 24, 1100, 10, 'player', 'player');

-- 2. Insert Badges
INSERT INTO badges (id, code, name, description, icon_url, category, xp_reward, coins_reward) VALUES
(1, 'FIRST_BLOOD', 'First Blood', 'Won your very first 1v1 CP Duel', '/badges/first_blood.svg', 'duel', 100, 50),
(2, 'RAPID_STRIKE', 'Rapid Strike', 'Solved a problem in under 3 minutes', '/badges/rapid_strike.svg', 'duel', 150, 75),
(3, 'SURVIVOR', 'Survivor', 'Won a duel in the final 30 seconds', '/badges/survivor.svg', 'duel', 200, 100),
(4, 'TREASURE_SEEKER', 'Treasure Seeker', 'Completed 10 daily quests', '/badges/treasure.svg', 'special', 250, 150),
(5, 'MASTER_TACTICIAN', 'Master Tactician', 'Won 5 consecutive ranked duels', '/badges/tactician.svg', 'duel', 300, 200),
(6, 'UNSTOPPABLE', 'Unstoppable', 'Maintained a 14-day solving streak', '/badges/unstoppable.svg', 'streak', 500, 350),
(7, 'DP_WIZARD', 'DP Wizard', 'Solved 50 Dynamic Programming problems', '/badges/dp_wizard.svg', 'topic', 400, 250);

-- 3. Award initial badges to Alex
INSERT INTO user_badges (user_id, badge_id) VALUES
(1, 1), (1, 2), (1, 3), (1, 4), (1, 5), (1, 6);

-- 4. Insert Avatar Cosmetics & Shop Items
INSERT INTO avatar_items (id, name, item_type, rarity, price_coins, required_level, image_url) VALUES
(1, 'Cyber Ninja Hood', 'avatar', 'rare', 300, 5, '/shop/cyber_ninja.png'),
(2, 'Obsidian Assassin', 'avatar', 'epic', 750, 15, '/shop/obsidian_assassin.png'),
(3, 'Quantum Phantom', 'avatar', 'legendary', 1500, 25, '/shop/quantum_phantom.png'),
(4, 'Neon Violet Ring', 'frame', 'rare', 250, 5, '/shop/frame_neon_violet.png'),
(5, 'Golden Legend Halo', 'frame', 'legendary', 1200, 20, '/shop/frame_golden_halo.png'),
(6, 'Cyberpunk City Skyline', 'banner', 'rare', 400, 8, '/shop/banner_cyber_city.png'),
(7, 'Adela Victorious Banner', 'banner', 'epic', 800, 12, '/shop/banner_3adela_done.png');

-- 5. Insert Daily Quests
INSERT INTO daily_quests (id, title, description, quest_type, target_count, xp_reward, coins_reward) VALUES
(1, 'Headshot Champion', 'Win 2 ranked 1v1 duels today', 'win_duels', 2, 120, 60),
(2, 'Loot Hunter', 'Solve 3 Div2 problems with rating >= 1200', 'solve_dp', 3, 150, 75),
(3, 'Daily Warrior', 'Complete 1 duel with 0 wrong submissions', 'win_duels', 1, 100, 50),
(4, 'Team Player', 'Participate in a tournament lobby or team room', 'play_tournament', 1, 80, 40);

-- Assign Quests to Alex
INSERT INTO user_quests (user_id, quest_id, current_progress, is_completed, assigned_date) VALUES
(1, 1, 2, TRUE, CURRENT_DATE()),
(1, 2, 1, FALSE, CURRENT_DATE()),
(1, 3, 1, TRUE, CURRENT_DATE()),
(1, 4, 0, FALSE, CURRENT_DATE());

-- 6. Insert Sample Challonge Tournament (Quarter-Finals 8-player Knockout)
INSERT INTO tournaments (
    id, slug, name, description, organizer_id, format, field_size, visibility, is_ranked,
    problem_min_rating, problem_max_rating, match_duration_minutes, series_length,
    status, start_time, stream_url
) VALUES (
    1,
    '3adela-cairo-clash-2026',
    '3adela Cairo Masters 2026',
    'Official knockout tournament featuring Egypt top competitive programmers. Live streamed with Challonge bracket progression.',
    4, -- amr_admin
    'single_elimination',
    8,
    'public',
    TRUE,
    1400,
    1800,
    30,
    'bo1',
    'in_progress',
    CURRENT_TIMESTAMP(),
    'https://twitch.tv/3adela_arena'
);

-- Register 8 Participants
INSERT INTO tournament_participants (tournament_id, user_id, seed, status) VALUES
(1, 1, 1, 'checked_in'),
(1, 2, 2, 'checked_in'),
(1, 3, 3, 'checked_in'),
(1, 5, 4, 'checked_in'),
(1, 6, 5, 'checked_in'),
(1, 7, 6, 'checked_in'),
(1, 8, 7, 'checked_in'),
(1, 4, 8, 'checked_in');

-- Insert Rounds: Quarter-Finals, Semi-Finals, Final
INSERT INTO tournament_rounds (id, tournament_id, round_number, round_name, bracket_side, is_completed) VALUES
(1, 1, 1, 'Quarter-Finals', 'winners', FALSE),
(2, 1, 2, 'Semi-Finals', 'winners', FALSE),
(3, 1, 3, 'Grand Final', 'final', FALSE);

-- Insert Matches for Quarter-Finals (Round 1)
-- Bracket seeding rule: 1 vs 8, 4 vs 5, 2 vs 7, 3 vs 6
INSERT INTO tournament_matches (id, tournament_id, round_id, slot_number, player1_id, player2_id, score1, score2, winner_id, status) VALUES
(1, 1, 1, 1, 1, 4, 1, 0, 1, 'completed'),   -- Match 1: Seed 1 (Alex) beats Seed 8 (Amr)
(2, 1, 1, 2, 5, 6, 0, 0, NULL, 'live'),       -- Match 2: Seed 4 (Ziad) vs Seed 5 (Omar)
(3, 1, 1, 3, 2, 8, 0, 0, NULL, 'ready'),      -- Match 3: Seed 2 (Nour) vs Seed 7 (Tariq)
(4, 1, 1, 4, 3, 7, 0, 0, NULL, 'ready'),      -- Match 4: Seed 3 (Kareem) vs Seed 6 (Youssef)
-- Semi-Finals Slots (Pending winners)
(5, 1, 2, 1, 1, NULL, 0, 0, NULL, 'pending'), -- Winner of Match 1 vs Winner of Match 2
(6, 1, 2, 2, NULL, NULL, 0, 0, NULL, 'pending'), -- Winner of Match 3 vs Winner of Match 4
-- Final Slot
(7, 1, 3, 1, NULL, NULL, 0, 0, NULL, 'pending'); -- Winner of SF1 vs Winner of SF2

-- Link next_match_id
UPDATE tournament_matches SET next_match_id = 5 WHERE id IN (1, 2);
UPDATE tournament_matches SET next_match_id = 6 WHERE id IN (3, 4);
UPDATE tournament_matches SET next_match_id = 7 WHERE id IN (5, 6);

-- 7. Insert Sample Active Duel (Associated with Live Tournament Match #2)
INSERT INTO matches (
    id, room_code, tournament_match_id, player1_id, player2_id,
    cf_contest_id, cf_index, problem_name, problem_rating, problem_tags, problem_url,
    format, duration_seconds, start_time, result, is_ranked
) VALUES (
    1,
    '3ADELA-LIVE-1',
    2,
    5, -- Ziad
    6, -- Omar
    1899,
    'C',
    'Yarik and Array',
    1400,
    JSON_ARRAY('dp', 'greedy'),
    'https://codeforces.com/problemset/problem/1899/C',
    'speed_race',
    1800,
    CURRENT_TIMESTAMP(),
    'in_progress',
    TRUE
);

-- -----------------------------------------------------------------------------
-- 15. TEAM DUELS & MULTI-TEAM ROOMS (Team vs Team CP Battles)
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS team_duel_submissions;
DROP TABLE IF EXISTS team_duel_solves;
DROP TABLE IF EXISTS team_duel_messages;
DROP TABLE IF EXISTS team_duel_members;
DROP TABLE IF EXISTS team_duels;

CREATE TABLE team_duels (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    room_code VARCHAR(20) NOT NULL UNIQUE,
    title VARCHAR(150) NOT NULL DEFAULT 'مبارزة الفرق التنافسية',
    creator_id BIGINT UNSIGNED NOT NULL,
    team_count INT UNSIGNED NOT NULL DEFAULT 2,          -- 2, 3, or 4 teams
    members_per_team INT UNSIGNED NOT NULL DEFAULT 2,    -- 1 to 5 players per team
    problem_count INT UNSIGNED NOT NULL DEFAULT 3,      -- 1 to 14 problems
    duration_seconds INT NOT NULL DEFAULT 3600,         -- up to 5 hours (18000s)
    min_rating INT DEFAULT 1000,
    max_rating INT DEFAULT 1600,
    tags JSON DEFAULT NULL,
    problems JSON DEFAULT NULL,                         -- list of fetched Codeforces problems
    team_names JSON DEFAULT NULL,                       -- custom names chosen by team members
    start_time TIMESTAMP NULL DEFAULT NULL,
    end_time TIMESTAMP NULL DEFAULT NULL,
    winner_team_idx INT DEFAULT NULL,                   -- 0, 1, 2, 3
    result ENUM('in_progress', 'completed', 'cancelled') DEFAULT 'in_progress',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE team_duel_members (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_duel_id BIGINT UNSIGNED NOT NULL,
    team_idx INT NOT NULL DEFAULT -1,                   -- -1: Waiting Lobby, 0: Alpha, 1: Beta, 2: Gamma, 3: Delta
    user_id BIGINT UNSIGNED NOT NULL,
    is_ready BOOLEAN DEFAULT FALSE,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_duel_user (team_duel_id, user_id),
    FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE team_duel_messages (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_duel_id BIGINT UNSIGNED NOT NULL,
    team_idx INT DEFAULT -1,                             -- -1 for All Chat, or 0,1,2,3 for Team Chat
    sender_id BIGINT UNSIGNED DEFAULT NULL,
    sender_name VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE team_duel_solves (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_duel_id BIGINT UNSIGNED NOT NULL,
    team_idx INT NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    problem_index VARCHAR(50) NOT NULL,
    problem_name VARCHAR(150) NOT NULL,
    cf_submission_id BIGINT UNSIGNED NOT NULL,
    solved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_team_problem (team_duel_id, team_idx, problem_index),
    FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE team_duel_submissions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_duel_id BIGINT UNSIGNED NOT NULL,
    team_idx INT NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    cf_submission_id BIGINT UNSIGNED NOT NULL UNIQUE,
    problem_index VARCHAR(50) NOT NULL,
    problem_name VARCHAR(150) NOT NULL,
    verdict VARCHAR(50) NOT NULL,
    passed_test_count INT DEFAULT 0,
    time_consumed_ms INT DEFAULT 0,
    memory_consumed_bytes BIGINT DEFAULT 0,
    submitted_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (team_duel_id) REFERENCES team_duels(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- End of Initialization Script
-- =============================================================================



-- =============================================================================
-- RANKED DUEL SYSTEM (Added in v2.0)
-- =============================================================================

-- Ranked points and stats columns on users (separate from duel_rating Elo)
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS ranked_points INT DEFAULT 0;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS ranked_wins INT DEFAULT 0;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS ranked_losses INT DEFAULT 0;
-- (Use migrate_ranked2.js to safely add these columns)

CREATE TABLE IF NOT EXISTS ranked_duels (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    player1_id BIGINT UNSIGNED NOT NULL,
    player2_id BIGINT UNSIGNED NOT NULL,
    winner_id BIGINT UNSIGNED DEFAULT NULL,
    loser_id BIGINT UNSIGNED DEFAULT NULL,
    problem JSON NOT NULL,
    room_code VARCHAR(32) UNIQUE NOT NULL,
    status ENUM('in_progress','completed','cancelled') DEFAULT 'in_progress',
    p1_rating_before INT DEFAULT 1200,
    p2_rating_before INT DEFAULT 1200,
    ranked_points_p1 INT DEFAULT 0,
    ranked_points_p2 INT DEFAULT 0,
    start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    end_time TIMESTAMP NULL,
    FOREIGN KEY (player1_id) REFERENCES users(id),
    FOREIGN KEY (player2_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
