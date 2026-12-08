# AGENTS.md — プロジェクト引き継ぎコンテキスト

このファイルは、別環境へ `git clone` したあとや新しいチャットセッションでも、これまでの開発文脈を引き継いで作業を続けられるようにするためのメモです。

## プロジェクト概要
- **プロジェクト名**: NEON BREAKER（ブロック崩しゲーム）
- **技術スタック**: 外部ライブラリ・ビルドツールなしの純粋な HTML / CSS / JavaScript（Canvas 2D + Web Audio API）
- **言語・UI**: 日本語 UI

## 実装済みの仕様（`game.js`）
- 60fps `requestAnimationFrame` + `dt` クランプによる安定した物理演算
- 3ステージ構成（ステージ1: 5段、ステージ2: 2ヒット耐久ブロック含む6段、ステージ3: 3ヒット耐久コア含む7段）
- 4種類のパワーアップ（`wide`, `multi`, `slow`, `life`）
- コンボ加点、`localStorage`（キー: `neon_breaker_high_score`）でのハイスコア保存
- Web Audio API による効果音生成（ミュート切替あり）

## これまでの作業履歴・引き継ぎ事項
- `/home/ti/block-breaker` で作成後、`/home/ti/Github/hello prroject` にコピーして Git 管理を開始
- Git 設定: `user.name = ti`, `user.email = t.s.izumi@gmail.com`
- ブランチ構成: `main`
- 次に作業を再開するときは、まず `README.md` と `game.js` を確認し、追加したい機能（例: 新ステージ、レーザー、難易度選択、BGM、モバイルUI最適化など）から進めてください。
