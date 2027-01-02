[English](README.md) · **日本語**　｜　[使い方](#使い方) · [困ったとき](#困ったとき) · [プライバシー](PRIVACY.ja.md)

# <img src="assets/icons/icon48.png" width="40" alt=""> Fullscreen Video Auto Orientation

**スマホを縦に持ったまま、横長の動画を全画面で大きく。** FVAOは全画面に入るときに動画の縦横比と画面の大きさを比べ、映像がより大きく映る向きに画面を固定します。全画面を閉じると固定を解除します。

[**Chrome ウェブストアからインストール**](https://chromewebstore.google.com/detail/fullscreen-video-auto-ori/icoagilbjajgmcgbpdccgbbkjgbnhiic)　·　[手動導入用 0.2.1（ZIP）](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases/download/v0.2.1/fvao-chromium-0.2.1.zip)　·　[リリースノート](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases/tag/v0.2.1)　·　[不具合を報告](https://github.com/knocker-g/FullscreenVideoAutoOrientation/issues)

> **動作確認環境**　公開中の0.2.1は、Android版Quettaの実機でストアからの導入と回転を確認しました。拡張機能の導入と画面の向きの固定に対応するブラウザが必要です。一般的なPC版Chromeでは画面の固定を拒否されることがあります。Android版Google Chromeには拡張機能を導入できません。

> **1.0.0について**　初めての正式安定版を[準備中](docs/releases/v1.0.0.md)です（未公開）。アイコンが新しくなり、回転動作は0.2.1と同じです。

## インストール

### Chrome ウェブストアから（推奨）

1. ストアからの導入に対応したブラウザで[Chrome ウェブストア](https://chromewebstore.google.com/detail/fullscreen-video-auto-ori/icoagilbjajgmcgbpdccgbbkjgbnhiic)を開き、拡張機能を追加します。
2. 開いていた動画のページを再読み込みします。

更新は通常、ブラウザが自動で行います。Android版Quettaでは、ストアから0.2.1を導入できることを確認しています。

### ZIPで手動導入

1. [`fvao-chromium-0.2.1.zip`](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases/download/v0.2.1/fvao-chromium-0.2.1.zip) を端末に保存します。GitHubが自動生成する「Source code」は開発用です。
2. Quettaの拡張機能管理画面で、ローカルの拡張機能としてZIPを読み込みます。
3. 拡張機能が有効になっていることを確認し、開いていた動画のページを再読み込みします。

**導入前にご確認ください。** ブラウザが許可するすべてのHTTPSページで、動画のないページにもスクリプトが読み込まれます。インストール時に警告が表示されない場合も同じです。保存するのは端末内のON/OFF設定だけで、FVAOから外部への送信はありません。[データの取り扱い](PRIVACY.ja.md)

## 使い方

動画を再生し、いつも使っているプレーヤーの全画面ボタンを押します。拡張機能を毎回開く必要はありません。

アイコンの絵柄は1.0.0のものです。0.2.1では、動画の枠を2本の矢印が囲む絵柄です。

| 状態 | 動作 |
| --- | --- |
| <img src="assets/icons/icon32.png" width="26" alt=""> **ON**（初期状態） | 全画面に入るたびに画面の向きを判定します。 |
| <img src="assets/icons/icon32_off.png" width="26" alt=""> **OFF** | FVAOによる固定を解除し、以降の回転制御を止めます。ブラウザやサイト自身が回転させる場合があります。 |

拡張機能のアイコンを押すと、すべてのタブで設定が切り替わり、再起動後も維持されます。全画面中にアイコンが使えない場合は、いったん全画面を閉じて操作します。ONに戻すと、次に全画面に入ったときから有効です。

0.2.1からは、拡張機能とボタンの説明がブラウザの言語に合わせて日本語または英語で表示されます。その他の言語では英語です。

### どちらに回転する？

動画の縦横比を保って画面に収めたとき、表示面積がもう一方の **1.10倍以上** になる向きを選びます。たとえば16:9の横動画は横向き、9:16の縦動画は縦向きが有利です。正方形の動画など、差が10%未満なら固定を要求しません。

- 判定は全画面開始時の1回です。全画面のまま次の動画に移っても再判定しません。
- 動画が複数ある場合は、再生中で全画面領域に最も大きく映るものを優先します。再生中の候補がなければ、一時停止・終了した動画も対象です。
- 全画面の対象が記事やゲームでも、中に動画があれば判定対象になる場合があります。

## 困ったとき

| 症状 | 確認すること |
| --- | --- |
| 回転しない | HTTPSページでサイトへのアクセスが許可されているか確認し、再読み込みします。動画の再生が始まってから、もう一度全画面にします。 |
| 特定のサイトでだけ動かない | iframeやShadow DOM内の動画、サイト独自の疑似全画面、寸法をまだ取得できない動画は対象外です。 |
| OFFでも回転する | ブラウザ・サイト・OSの自動回転を確認します。OFFで停止するのはFVAOの制御だけです。 |
| 全画面を閉じても縦に戻らない | FVAOは固定を解除します。その後の向きは端末やサイトの設定に従います。サイトが同時に固定した場合はその固定も解除されることがあります。 |
| チャットが映像に重なる | FVAOはページのレイアウトを変更しません。プレーヤー側でチャットを閉じてください。 |

**ZIPからストア版への切り替え**　先に手動で入れたFVAOを削除してください。ブラウザは別の拡張機能として扱うため、残すと両方が動作します。設定はONに戻ります。

**更新・削除**　手動導入の場合、新しいZIPに入れ替えたら、開いているページを再読み込みします。不具合があれば[以前のリリース](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases)から元の版に戻せます。拡張機能を削除すると設定も消え、再インストール時はONになります。

**サポート**　[GitHub Issues](https://github.com/knocker-g/FullscreenVideoAutoOrientation/issues)で日本語で報告できます。拡張機能・ブラウザ・OSの版、動画の向き、再現手順、期待した動作と実際の動作を添えてください。投稿は公開されます。アカウント名、非公開URL、Cookieなどは含めないでください。対応はベストエフォートです。

## 検証と開発

0.2.0ではQuettaでYouTubeの横動画・縦動画、他のHTTPSサイトの動画、動画のない全画面を確認しました。全画面中の切り替えはツールバーが開けず、模擬試験のみです。PC版Chromeの試験では回転要求を記録する代替APIを使っています。

0.2.1では、PC版Chromeで日本語・英語の表示を確認しました。スクリプトとアイコンは0.2.0と同一です。所有者がAndroid版Quettaの実機にストアから導入し、回転を確認しました。

1.0.0（未公開）のスクリプトは0.2.1と同一です。新しいアイコン、バッジ、設定の維持をPC版Chromeで確認しました。実機では未確認です。

[開発・保守手順（英語）](docs/maintenance.md) · [検証範囲と診断ログ（英語）](README.md#troubleshooting) · [MITライセンス](LICENSE)
