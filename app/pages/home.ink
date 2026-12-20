<script setup>
import { createPage } from '../../src/page.js'
export default createPage()
</script>

<page>
  <view class="hud">
    <view class="line head">
      <view class="brand"><view class="signal"></view><text class="key">Orca</text></view>
      <text class="meta label">{{label}}</text>
    </view>
    <view class="body" ink:if="{{showingList}}">
      <view class="line summary">
        <text class="key clip">{{title}}</text>
        <text class="meta">{{subtitle}}</text>
      </view>
      <view ink:for="{{rows}}" ink:key="number" class="line bot {{item.focus}}">
        <text class="num">{{item.number}}</text>
        <text class="name">{{item.name}}</text>
        <text class="tag">{{item.tag}}</text>
      </view>
    </view>
    <view ink:if="{{showingText}}" class="body">
      <text class="key clip subject">{{title}}</text>
      <view class="line details">
        <text class="meta">{{subtitle}}</text>
        <text class="meta">{{tip}}</text>
      </view>
      <view ink:for="{{lines}}" ink:key="number" class="copy">
        <text class="words">{{item.text}}</text>
      </view>
    </view>
    <view ink:if="{{!showingList && !showingText}}" class="body center">
      <view class="target">
        <view class="tl"></view><view class="tr"></view>
        <view class="bl"></view><view class="br"></view>
        <view class="beam"></view>
      </view>
      <text class="title">{{title}}</text>
      <text class="desc">{{subtitle}}</text>
      <text class="meta">{{tip}}</text>
    </view>
    <view class="line footer">
      <text class="key">{{action}}</text>
      <text class="meta">{{back}}</text>
    </view>
  </view>
</page>

<style>
.hud { width:480px; height:352px; padding:12px 18px; box-sizing:border-box; background-color:#000000; display:flex; flex-direction:column; }
.line, .brand { display:flex; flex-direction:row; align-items:center; justify-content:space-between; }
.head { height:42px; border-bottom:1px solid #006600; }
.brand { gap:10px; }
.signal { width:10px; height:10px; border:2px solid #00ff00; border-radius:6px; }
.key, .name { font-size:21px; line-height:28px; font-weight:500; color:#00ff00; }
.meta, .tag, .num { font-size:17px; line-height:24px; color:#00cd00; }
.body { display:flex; flex-direction:column; height:242px; }
.center { align-items:center; justify-content:center; gap:6px; }
.target { position:relative; width:72px; height:64px; margin-bottom:12px; }
.tl, .tr, .bl, .br { position:absolute; width:16px; height:16px; }
.tl, .tr { top:0; border-top:2px solid #00f000; }
.bl, .br { bottom:0; border-bottom:2px solid #00f000; }
.tl, .bl { left:0; border-left:2px solid #00f000; }
.tr, .br { right:0; border-right:2px solid #00f000; }
.beam { position:absolute; left:8px; top:31px; height:2px; width:56px; background-color:#00a800; }
.title { font-size:26px; line-height:36px; color:#00ff00; font-weight:500; }
.desc { font-size:19px; line-height:28px; color:#00e000; }
.clip, .label { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.label { max-width:330px; }
.clip { max-width:430px; }
.subject { margin-top:8px; }
.details { height:40px; border-bottom:1px solid #005500; margin-bottom:7px; }
.copy { height:30px; }
.words { font-size:20px; line-height:29px; color:#00ff00; white-space:pre; }
.summary { height:48px; }
.bot { height:46px; border-left:3px solid #000000; padding:0 8px; gap:10px; }
.num { width:32px; font-family:monospace; }
.name { flex:1; color:#00d000; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.selected { border-left-color:#00ff00; background-color:#001e00; }
.selected .name, .tag { color:#00ff00; }
.footer { height:44px; border-top:1px solid #006600; }
.footer .key { font-size:18px; }
</style>
