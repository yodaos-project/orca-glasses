<script setup>
import { createPage } from '../../src/page.js'
export default createPage()
</script>

<page>
  <view class="hud">
    <view class="line head">
      <view class="group heading">
        <image class="icon {{header}}" src="{{icons[header]}}"></image>
        <text class="subject">{{title}}</text>
        <text class="index" ink:if="{{showingList && subtitle}}">{{subtitle}}</text>
      </view>
      <view class="group identity {{badge === 'attention' ? 'totals' : ''}}" ink:if="{{label}}">
        <text class="label" ink:if="{{badge === 'attention'}}">Needs you</text>
        <image class="small" ink:if="{{badge && badge !== 'attention'}}" src="{{icons[badge]}}"></image>
        <text class="{{badge === 'attention' ? 'count' : 'label'}}">{{label}}</text>
      </view>
    </view>

    <view ink:if="{{showingList}}" class="body list">
      <image class="cursor" src="{{icons.focus}}" style="transform:translateY({{focusY}}px);"></image>
      <view ink:for="{{rows}}" ink:key="number" class="group row {{item.focus}} row-{{item.icon}}">
        <view ink:if="{{item.initial}}" class="avatar">
          <text class="initial">{{item.initial}}</text>
        </view>
        <image ink:if="{{!item.initial}}" class="icon" src="{{icons[item.icon]}}"></image>
        <text class="name">{{item.name}}</text>
        <text ink:if="{{item.tag}}" class="tag">{{item.tag}}</text>
        <text ink:if="{{item.count}}" class="count">{{item.count}}</text>
        <image ink:if="{{item.focus}}" class="small arrow" src="{{icons.enter}}"></image>
      </view>
    </view>

    <view ink:if="{{showingText}}" class="body">
      <view class="line details">
        <view class="group">
          <image class="small" src="{{icons[role]}}"></image>
          <text class="meta">{{subtitle}}</text>
        </view>
        <text class="index">{{tip}}</text>
      </view>
      <view class="track"><view ink:if="{{progress}}" class="progress" style="width:{{progress}}%;"></view></view>
      <scroll-view ink:if="{{markdown}}" id="message-scroll" class="message-scroll" scroll-y="{{true}}" scroll-top="{{messageTop}}">
        <streamdown class="markdown" content="{{markdown}}"></streamdown>
      </scroll-view>
      <view ink:for="{{lines}}" ink:key="number" class="copy">
        <text class="words">{{item.text}}</text>
      </view>
    </view>

    <view ink:if="{{effect === 'sweep'}}" class="body center">
      <view class="finder">
        <video ink:if="{{previewSrc}}" id="{{previewId}}" class="camera" src="{{previewSrc}}" autoplay muted
          object-fit="contain" bindplaying="videoEvent" binderror="videoEvent"></video>
        <canvas ink:if="{{!previewSrc}}" id="finder" class="camera" width="416" height="234"></canvas>
        <image class="brackets" src="{{icons.finder}}"></image>
        <image class="beam" src="{{icons.beam}}"></image>
      </view>
    </view>

    <view ink:if="{{!showingList && !showingText && effect !== 'sweep'}}" class="body center">
      <view ink:if="{{effect === 'ready'}}" class="scan">
        <image class="reticle" src="{{icons.reticle}}"></image>
        <image class="qr" src="{{icons.code}}"></image>
      </view>
      <view ink:if="{{stages.length}}" class="journey">
        <view ink:for="{{stages}}" ink:key="icon" class="milestone {{item.phase}}">
          <view ink:if="{{item.line}}" class="link"></view>
          <view class="node">
            <image class="step-icon" src="{{icons[item.symbol]}}"></image>
          </view>
        </view>
      </view>
      <view ink:if="{{effect === 'listen'}}" class="meter">
        <image class="mic" src="{{icons.mic}}"></image>
        <view ink:for="{{dots}}" ink:key="id" class="dot {{item.speed}}"></view>
      </view>
      <image ink:if="{{glyph && !stages.length && effect !== 'ready' && effect !== 'listen'}}" class="symbol {{effect}}" src="{{icons[glyph]}}"></image>
      <view class="group">
        <image ink:if="{{stages.length && effect === 'busy'}}" class="spinning" src="{{icons.spinner}}"></image>
        <text class="notice">{{notice}}</text>
      </view>
      <text class="desc" ink:if="{{subtitle}}">{{subtitle}}</text>
    </view>

    <view class="line footer">
      <view class="group">
        <image ink:if="{{action}}" class="gesture" src="{{icons.tap}}"></image>
        <image ink:if="{{action}}" class="icon" src="{{icons[action]}}"></image>
        <text ink:if="{{caption}}" class="label">{{caption}}</text>
      </view>
      <view class="group middle">
        <image ink:if="{{connected}}" class="small" src="{{icons.check}}"></image>
        <text ink:if="{{connected}}" class="label">Connected</text>
        <image ink:if="{{wakeReady}}" class="small" src="{{icons.mic}}"></image>
        <text ink:if="{{wakeReady}}" class="label">Say “乐奇”</text>
        <text ink:if="{{tip && !showingText}}" class="muted">{{tip}}</text>
        <image ink:if="{{!connected && shortcut}}" class="gesture" src="{{icons.up}}"></image>
        <image ink:if="{{!connected && shortcut}}" class="small" src="{{icons[shortcut]}}"></image>
        <image ink:if="{{!connected && !shortcut && (showingText || showingList)}}" class="gesture" src="{{icons.swipe}}"></image>
      </view>
      <view ink:if="{{back}}" class="group">
        <image class="gesture" src="{{icons.double}}"></image>
        <image class="icon" src="{{icons[back]}}"></image>
      </view>
    </view>
  </view>
</page>

<style>
.hud { --image-svg-tint:#00ff00; width:480px; height:352px; padding:12px 18px; box-sizing:border-box; background-color:#000000; display:flex; flex-direction:column; }
.line, .group, .meter { display:flex; flex-direction:row; align-items:center; }
.line { justify-content:space-between; }
.group { gap:8px; }
.head { height:44px; }
.heading { flex:1; min-width:0; max-width:252px; }
.identity { flex-shrink:0; max-width:188px; }
.totals { max-width:228px; }
.icon, .small, .gesture { width:26px; height:26px; flex-shrink:0; }
.orca { width:40px; height:26px; margin-right:4px; }
.small, .gesture { width:22px; height:22px; }
.small { opacity:0.84; }
.gesture { opacity:0.64; }
.subject, .label, .name, .tag { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.subject { min-width:32px; max-width:216px; font-size:24px; line-height:32px; font-weight:600; color:#00ff00; }
.index, .label, .meta, .tag, .muted { font-size:17px; line-height:24px; color:#00c500; }
.index { font-family:monospace; }
.label { min-width:24px; max-width:155px; }
.muted { color:#00ae00; }
.body { display:flex; flex-direction:column; height:240px; }
.list { position:relative; padding-top:12px; gap:4px; box-sizing:border-box; }
.cursor { position:absolute; width:444px; height:52px; top:12px; left:0; transition:transform 150ms ease-out; }
.row { height:52px; padding:0 12px; gap:12px; opacity:0.82; transition:opacity 150ms ease-out; }
.avatar { display:flex; justify-content:center; align-items:center; width:32px; height:32px; background-color:#003c00; border-radius:8px; }
.initial { color:#00ff00; font-size:19px; line-height:26px; font-weight:600; }
.name { flex:1; font-size:22px; line-height:30px; font-weight:500; color:#00ff00; }
.row-pause { opacity:0.62; }
.count { min-width:26px; height:26px; line-height:26px; text-align:center; font-size:17px; font-weight:600; padding:0 6px; border-radius:13px; color:#000000; background-color:#00e000; box-sizing:border-box; }
.selected { opacity:1; }
.selected .avatar { background-color:#006300; }
.selected .tag { color:#00ff00; }
.arrow { animation:focus 150ms ease-out 1 both; }
.details { height:44px; }
.track { height:2px; background-color:#003300; margin-bottom:12px; }
.progress { height:2px; background-color:#00c600; }
.message-scroll { width:444px; height:182px; overflow:hidden; }
.markdown { width:444px; flex-shrink:0; font-size:20px; line-height:28px; color:#00ff00; overflow-wrap:anywhere; }
.copy { height:34px; }
.words { font-size:21px; line-height:32px; color:#00ff00; white-space:pre; }
.center { align-items:center; justify-content:center; gap:8px; }
.scan { position:relative; width:128px; height:128px; margin-bottom:8px; }
.reticle { width:128px; height:128px; }
.qr { position:absolute; top:32px; left:32px; width:64px; height:64px; }
.finder, .camera { width:416px; height:234px; }
.finder { position:relative; background-color:#001000; }
.camera { opacity:0.76; }
.brackets { --image-svg-tint:none; position:absolute; top:25px; left:116px; width:184px; height:184px; }
.beam { position:absolute; top:113px; left:130px; width:156px; height:8px; animation:sweep 1200ms ease-in-out infinite alternate both; }
.journey, .milestone, .node { display:flex; flex-direction:row; align-items:center; }
.journey { height:64px; margin-bottom:20px; }
.node { width:52px; height:52px; justify-content:center; border-radius:26px; box-sizing:border-box; }
.link { width:30px; height:2px; background-color:#00b300; }
.step-icon { width:32px; height:32px; }
.pending { opacity:0.44; }
.current .node, .failed .node { background-color:#003500; border:2px solid #00ea00; }
.current .node { animation:land 180ms ease-out 1 both; }
.spinning { width:24px; height:24px; animation:spin 600ms linear infinite; }
.symbol { width:64px; height:64px; margin-bottom:12px; }
.busy { width:52px; height:52px; animation:spin 500ms linear infinite; }
.flight { animation:lift 300ms ease-out 1 both; }
.success { animation:land 200ms ease-out 1 both; }
.meter { height:68px; gap:10px; padding:0 24px; border-radius:34px; background-color:#002400; margin-bottom:12px; }
.mic { width:32px; height:32px; margin-right:8px; }
.dot { width:8px; height:8px; background-color:#00ff00; border-radius:4px; animation:pulse 500ms ease-in-out infinite alternate both; }
.dot.b { animation-duration:350ms; animation-direction:alternate-reverse; }
.dot.c { animation-duration:450ms; }
.dot.d { animation-duration:400ms; animation-direction:alternate-reverse; }
.notice { font-size:26px; line-height:34px; color:#00ff00; font-weight:600; }
.desc { font-size:19px; line-height:26px; color:#00c600; }
.footer { position:relative; height:44px; }
.middle { position:absolute; width:200px; left:122px; top:0; height:44px; justify-content:center; }
@keyframes focus { from { transform:translateX(-4px); opacity:0.4; } to { transform:translateX(0px); opacity:1; } }
@keyframes sweep { from { transform:translateY(-74px); } to { transform:translateY(74px); } }
@keyframes spin { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }
@keyframes pulse { from { transform:translateY(-5px) scale(0.72); opacity:0.56; } to { transform:translateY(5px) scale(1.22); opacity:1; } }
@keyframes lift { from { transform:translateY(12px); opacity:0.45; } to { transform:translateY(0px); opacity:1; } }
@keyframes land { from { transform:scale(0.55); opacity:0.6; } to { transform:scale(1); opacity:1; } }
</style>
