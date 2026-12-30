# 云朵小灶 · v35（内置绘制版）

一个可以在浏览器里直接玩的治愈系厨房小游戏：合成食材、招待客人、做菜上菜，还有抽卡、衣橱、成就这些收集玩法。

## 在线玩

- 国内访问（推荐）：https://yunduo-kitchen.app.workbuddy.host/?sharecode=MQVSILYTT4
- GitHub Pages：https://asfhaa.github.io/yunduo-xiaozao/

手机、电脑浏览器都能打开，不用安装任何东西。存档保存在浏览器本地。

## 本地玩

下载本仓库后，直接双击 `index.html` 即可；或者在本目录起一个本地服务：

```bash
python -m http.server 8000
```

然后访问 http://localhost:8000 。

## 说明（v35 内置绘制版）

- 界面图标、食材、家具等画面全部用 SVG / 代码内置绘制，不再依赖大量 PNG 图片，整包不到 1 MB。
- 纯静态网页，不依赖后端，所有逻辑都在浏览器里运行。
- 进度只存在当前浏览器里，换设备或清缓存不会同步。

## 目录

- `index.html` — 游戏入口
- `app.js`、`kitchen-*.js` — 游戏逻辑
- `cloud-art.js`、`cloud-food.js` — 内置图形与食材绘制
- `style.css`、`panels.css`、`cloud-*.svg` — 界面样式与 SVG 素材
- `kitchen-meta-data.js` — 关卡、菜单、家具等数据
