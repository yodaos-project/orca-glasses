<script setup>
import { createPage } from '../../src/page.js'
export default createPage()
</script>

<page>
  <view class="hud">
    <view class="line head">
      <view class="group heading">
        <image class="icon" src="{{icons[header]}}"></image>
        <text class="subject">{{title}}</text>
        <text class="index" ink:if="{{showingList && subtitle}}">{{subtitle}}</text>
      </view>
      <view class="group" ink:if="{{label}}">
        <image class="small" ink:if="{{badge}}" src="{{icons[badge]}}"></image>
        <text class="label">{{label}}</text>
      </view>
    </view>

    <view ink:if="{{showingList}}" class="body list">
      <image class="cursor" src="{{icons.focus}}" style="transform:translateY({{focusY}}px);"></image>
      <view ink:for="{{rows}}" ink:key="number" class="group row {{item.focus}}">
        <image class="icon" src="{{icons[item.icon]}}"></image>
        <text class="name">{{item.name}}</text>
        <text ink:if="{{item.tag}}" class="tag">{{item.tag}}</text>
        <image ink:if="{{item.focus}}" class="small arrow" src="{{icons.enter}}"></image>
      </view>
    </view>

    <view ink:if="{{showingText}}" class="body">
      <view class="line details">
        <view class="group">
          <image class="small" src="{{icons[role]}}"></image>
          <text class="label">{{subtitle}}</text>
        </view>
        <text class="index">{{tip}}</text>
      </view>
      <view class="track"><view ink:if="{{progress}}" class="progress" style="width:{{progress}}%;"></view></view>
      <view ink:for="{{lines}}" ink:key="number" class="copy">
        <text class="words">{{item.text}}</text>
      </view>
    </view>

    <view ink:if="{{!showingList && !showingText}}" class="body center">
      <view class="instrument {{effect}}">
        <view ink:if="{{effect === 'listen'}}" class="wave">
          <view ink:for="{{bars}}" ink:key="id" class="bar {{item.speed}}" style="height:{{item.h}}px;"></view>
        </view>
        <image class="dial" src="{{icons.dial}}"></image>
        <image ink:if="{{effect === 'ready' || effect === 'sweep'}}" class="dial" src="{{icons.reticle}}"></image>
        <image ink:if="{{effect === 'busy' || effect === 'flight' || effect === 'listen' || effect === 'success'}}" class="dial orbit" src="{{icons.orbit}}"></image>
        <image ink:if="{{glyph}}" class="symbol" src="{{icons[glyph]}}"></image>
        <image ink:if="{{effect === 'sweep'}}" class="beam" src="{{icons.beam}}"></image>
      </view>
      <text class="notice">{{notice}}</text>
      <text class="desc" ink:if="{{subtitle}}">{{subtitle}}</text>
    </view>

    <view class="line footer">
      <view class="group">
        <image ink:if="{{action}}" class="gesture" src="{{icons.tap}}"></image>
        <image ink:if="{{action}}" class="icon" src="{{icons[action]}}"></image>
        <text ink:if="{{caption}}" class="label">{{caption}}</text>
      </view>
      <view class="group middle">
        <text ink:if="{{tip && !showingText}}" class="muted">{{tip}}</text>
        <image ink:if="{{shortcut}}" class="gesture" src="{{icons.up}}"></image>
        <image ink:if="{{shortcut}}" class="small" src="{{icons[shortcut]}}"></image>
        <image ink:if="{{!shortcut && (showingText || showingList)}}" class="gesture" src="{{icons.swipe}}"></image>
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
.line, .group, .wave { display:flex; flex-direction:row; align-items:center; }
.line { justify-content:space-between; }
.group { gap:9px; }
.head { height:42px; }
.heading { flex:1; }
.icon, .small, .gesture { width:26px; height:26px; flex-shrink:0; }
.small, .gesture { width:22px; height:22px; }
.small { opacity:0.84; }
.gesture { opacity:0.64; }
.subject, .label, .name { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.subject { min-width:30px; max-width:215px; font-size:22px; line-height:30px; font-weight:500; color:#00ff00; }
.index, .label, .tag, .muted { font-size:17px; line-height:24px; color:#00c500; }
.index { font-family:monospace; }
.label { min-width:24px; max-width:155px; }
.muted { color:#00ae00; }
.body { display:flex; flex-direction:column; height:242px; }
.list { position:relative; padding-top:14px; gap:4px; box-sizing:border-box; }
.cursor { position:absolute; width:444px; height:50px; top:14px; left:0; transition:transform 155ms ease-out; }
.row { height:50px; padding:0 14px; gap:13px; opacity:0.7; transition:opacity 160ms ease-out; }
.name { flex:1; font-size:22px; line-height:32px; color:#00ff00; }
.selected { opacity:1; }
.selected .tag { color:#00ff00; }
.arrow { animation:focus 180ms ease-out 1 both; }
.details { height:44px; }
.track { height:2px; background-color:#003300; margin-bottom:10px; }
.progress { height:2px; background-color:#00c600; transition:width 200ms ease-out; }
.copy { height:34px; }
.words { font-size:21px; line-height:32px; color:#00ff00; white-space:pre; }
.center { align-items:center; justify-content:center; gap:7px; }
.instrument { position:relative; width:144px; height:144px; }
.dial, .symbol, .beam, .wave { position:absolute; }
.dial { top:0; left:0; width:144px; height:144px; }
.symbol { left:46px; top:46px; width:52px; height:52px; }
.ready .symbol { opacity:0.94; }
.beam { top:66px; left:9px; width:126px; height:12px; animation:sweep 1050ms ease-in-out infinite alternate both; }
.busy .orbit, .flight .orbit { animation:spin 1750ms linear infinite; }
.listen .orbit { animation:breathe 900ms ease-in-out infinite alternate both; }
.flight .symbol { animation:launch 1000ms ease-in-out infinite both; }
.success .symbol { animation:land 340ms ease-out 1 both; }
.success .orbit { animation:settle 480ms ease-out 1 both; }
.wave { left:-107px; top:22px; width:358px; height:100px; justify-content:space-between; }
.bar { width:3px; background-color:#00ff00; border-radius:2px; animation:pulse 450ms ease-in-out infinite alternate both; }
.bar.b { animation-duration:330ms; animation-direction:alternate-reverse; }
.bar.c { animation-duration:610ms; }
.bar.d { animation-duration:510ms; animation-direction:alternate-reverse; }
.bar.space { width:144px; background-color:#000000; animation:none; }
.notice { font-size:24px; line-height:33px; color:#00ff00; font-weight:500; }
.desc { font-size:18px; line-height:26px; color:#00c600; }
.footer { position:relative; height:44px; }
.middle { position:absolute; width:200px; left:122px; top:0; height:44px; justify-content:center; }
@keyframes focus { from { transform:translateX(-7px); opacity:0.4; } to { transform:translateX(0px); opacity:1; } }
@keyframes sweep { from { transform:translateY(-40px); } to { transform:translateY(40px); } }
@keyframes spin { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }
@keyframes breathe { from { transform:scale(0.92); opacity:0.52; } to { transform:scale(1.04); opacity:1; } }
@keyframes pulse { from { transform:scaleY(0.25); opacity:0.5; } to { transform:scaleY(1); opacity:1; } }
@keyframes launch { 0% { transform:translate(-8px,8px); opacity:0.42; } 60% { transform:translate(3px,-3px); opacity:1; } 100% { transform:translate(9px,-9px); opacity:0.42; } }
@keyframes land { from { transform:scale(0.55); opacity:0.6; } to { transform:scale(1); opacity:1; } }
@keyframes settle { from { transform:rotate(-80deg); } to { transform:rotate(0deg); } }
</style>
