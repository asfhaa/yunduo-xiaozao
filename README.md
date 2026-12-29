# 云朵小灶

一个可以在浏览器里直接玩的治愈系厨房小游戏：合成食材、招待客人、做菜上菜，还有抽卡、衣橱、成就这些收集玩法。

## 在线玩

https://asfhaa.github.io/yunduo-xiaozao/

手机、电脑浏览器都能打开，不用安装任何东西。存档保存在浏览器本地。

## 本地玩

下载本仓库后，直接双击 `index.html` 即可；或者在本目录起一个本地服务：

```bash
python -m http.server 8000
```

然后访问 http://localhost:8000 。

## 目录

- `index.html` — 游戏入口
- `app.js`、`kitchen-*.js`、`cloud-*.js` — 游戏逻辑与素材
- `style.css`、`art-*.css`、`panels.css` — 界面样式
- `art/` — 图片素材（背景、角色、菜品等）

## 说明

- 游戏是纯静态网页，不依赖后端，所有逻辑都在浏览器里运行。
- 进度只存在当前浏览器里，换设备或清缓存不会同步。
