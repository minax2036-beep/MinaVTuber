# MinaVTuber

HTML / CSS / JavaScriptで開発する、自作Live2D風VTuberシステム。

## 現在の機能（Prototype 0.1）

- Webカメラ接続（ブラウザ内で処理）
- MediaPipe Face Landmarkerによる顔検出
- 顔の位置・向きの取得
- 目の開閉・口の開閉の取得
- Canvasによる自作2Dアバター描画
- 顔追従感度・背景グリッド設定

## 起動方法

カメラAPIを使うため、file:// ではなく localhost または HTTPS で開いてください。

Pythonがインストールされている場合：

```bash
python3 -m http.server 8000
```

ブラウザで http://localhost:8000 を開き、「トラッキング開始」を押します。

## 技術構成

- HTML / CSS
- JavaScript ES Modules
- Canvas 2D
- MediaPipe Tasks Vision (Face Landmarker)

カメラ映像はブラウザ内で処理し、アプリから外部サーバーへ送信しません。MediaPipeのライブラリとモデルはCDNから読み込みます。

## 今後の予定

1. 画像パーツの読み込み
2. 独自メッシュ変形エンジン
3. 目・口・眉のパラメータ制御
4. 髪やアクセサリーの物理演算
5. 背景透過・OBS連携
