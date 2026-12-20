<script setup>
import { createPage } from '../../src/page.js'
export default createPage()
</script>

<page>
  <view class="hud">
    <view class="line head">
      <view class="heading">
        <text class="subject">{{title}}</text>
        <text class="muted" ink:if="{{showingList}}">{{subtitle}}</text>
      </view>
      <text class="muted label">{{label}}</text>
    </view>
    <view ink:if="{{showingList}}" class="body list">
      <view ink:for="{{rows}}" ink:key="number" class="line row {{item.focus}}">
        <text class="name">{{item.name}}</text>
        <text class="tag">{{item.tag}}</text>
      </view>
    </view>
    <view ink:if="{{showingText}}" class="body">
      <view class="line details">
        <text class="muted">{{subtitle}}</text>
        <text class="muted">{{tip}}</text>
      </view>
      <view ink:for="{{lines}}" ink:key="number" class="copy">
        <text class="words">{{item.text}}</text>
      </view>
    </view>
    <view ink:if="{{!showingList && !showingText}}" class="body center">
      <view class="target" ink:if="{{scanMark}}">
        <view class="tl"></view><view class="tr"></view>
        <view class="bl"></view><view class="br"></view>
      </view>
      <text class="notice">{{notice}}</text>
      <text class="desc" ink:if="{{subtitle}}">{{subtitle}}</text>
      <text class="muted" ink:if="{{tip}}">{{tip}}</text>
    </view>
    <view class="line footer">
      <text class="hint">{{action}}</text>
      <text class="muted">{{back}}</text>
    </view>
  </view>
</page>

<style>
.hud { width:480px; height:352px; padding:12px 18px; box-sizing:border-box; background-color:#000000; display:flex; flex-direction:column; }
.line, .heading { display:flex; flex-direction:row; align-items:center; }
.line { justify-content:space-between; }
.head { height:42px; }
.heading { flex:1; gap:12px; }
.subject, .label, .name { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.subject { max-width:240px; font-size:23px; line-height:32px; font-weight:500; color:#00ff00; }
.muted, .tag { font-size:17px; line-height:24px; color:#00b800; }
.label { max-width:192px; }
.body { display:flex; flex-direction:column; height:242px; }
.list { padding-top:14px; gap:4px; box-sizing:border-box; }
.row { height:50px; padding:0 14px; border-left:2px solid #000000; gap:12px; }
.name { flex:1; font-size:22px; line-height:32px; color:#00c600; }
.selected { border-left-color:#00ff00; background-color:#001f00; }
.selected .name, .selected .tag { color:#00ff00; }
.details { height:44px; border-bottom:1px solid #003d00; margin-bottom:12px; }
.copy { height:34px; }
.words { font-size:21px; line-height:32px; color:#00ff00; white-space:pre; }
.center { align-items:center; justify-content:center; gap:8px; }
.target { position:relative; width:60px; height:52px; margin-bottom:10px; }
.tl, .tr, .bl, .br { position:absolute; width:14px; height:14px; }
.tl, .tr { top:0; border-top:2px solid #00c600; }
.bl, .br { bottom:0; border-bottom:2px solid #00c600; }
.tl, .bl { left:0; border-left:2px solid #00c600; }
.tr, .br { right:0; border-right:2px solid #00c600; }
.notice { font-size:26px; line-height:36px; color:#00ff00; font-weight:500; }
.desc { font-size:19px; line-height:28px; color:#00c600; }
.footer { height:44px; }
.hint { font-size:18px; line-height:26px; color:#00d400; }
</style>
