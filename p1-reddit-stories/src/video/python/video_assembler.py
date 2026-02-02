#!/usr/bin/env python3
"""
Video Assembler for Reddit Stories
Combines background footage, narration audio, and subtitles
"""

import os
import sys
import json
import argparse
from pathlib import Path
from typing import Optional, Dict, List, Any
import subprocess

# MoviePy imports
from moviepy.editor import (
    VideoFileClip,
    AudioFileClip,
    TextClip,
    CompositeVideoClip,
    concatenate_videoclips,
    ColorClip,
    CompositeAudioClip,
)
from moviepy.video.tools.subtitles import SubtitlesClip
from moviepy.config import change_settings
import numpy as np

# Try to find ImageMagick
IMAGEMAGICK_PATHS = [
    "/opt/homebrew/bin/convert",  # macOS Homebrew ARM
    "/usr/local/bin/convert",     # macOS Homebrew Intel
    "/usr/bin/convert",           # Linux
]

for path in IMAGEMAGICK_PATHS:
    if os.path.exists(path):
        change_settings({"IMAGEMAGICK_BINARY": path})
        break


class VideoAssembler:
    """Assembles final video from components"""
    
    def __init__(self, config: Dict[str, Any]):
        self.config = config
        self.width = config.get("width", 1080)
        self.height = config.get("height", 1920)
        self.fps = config.get("fps", 30)
        self.output_dir = Path(config.get("output_dir", "./output/video"))
        self.output_dir.mkdir(parents=True, exist_ok=True)
        
    def create_background(
        self,
        duration: float,
        background_path: Optional[str] = None,
        loop: bool = True
    ) -> VideoFileClip:
        """Create background video clip"""
        
        if background_path and os.path.exists(background_path):
            # Load video background
            bg_clip = VideoFileClip(background_path)
            
            # Resize to fit target dimensions while maintaining aspect ratio
            bg_clip = self._resize_and_crop(bg_clip)
            
            # Loop if needed
            if loop and bg_clip.duration < duration:
                n_loops = int(np.ceil(duration / bg_clip.duration))
                bg_clip = concatenate_videoclips([bg_clip] * n_loops)
            
            # Trim to exact duration
            bg_clip = bg_clip.subclip(0, duration)
            
        else:
            # Create solid color background
            bg_clip = ColorClip(
                size=(self.width, self.height),
                color=(20, 20, 25),  # Dark gray/black
                duration=duration
            )
        
        return bg_clip.set_fps(self.fps)
    
    def _resize_and_crop(self, clip: VideoFileClip) -> VideoFileClip:
        """Resize and crop video to target dimensions"""
        # Calculate scaling to cover target dimensions
        clip_ratio = clip.w / clip.h
        target_ratio = self.width / self.height
        
        if clip_ratio > target_ratio:
            # Clip is wider, scale by height
            new_height = self.height
            new_width = int(clip_ratio * new_height)
        else:
            # Clip is taller, scale by width
            new_width = self.width
            new_height = int(new_width / clip_ratio)
        
        # Resize
        clip = clip.resize(newsize=(new_width, new_height))
        
        # Center crop
        x_center = new_width // 2
        y_center = new_height // 2
        x1 = x_center - self.width // 2
        y1 = y_center - self.height // 2
        
        clip = clip.crop(x1=x1, y1=y1, x2=x1 + self.width, y2=y1 + self.height)
        
        return clip
    
    def create_subtitle_clip(
        self,
        subtitles: List[Dict[str, Any]],
        duration: float,
        style: Dict[str, Any]
    ) -> CompositeVideoClip:
        """Create animated subtitle overlay"""
        
        subtitle_clips = []
        
        font_name = style.get("fontName", "Arial-Bold")
        font_size = style.get("fontSize", 48)
        font_color = style.get("fontColor", "white")
        stroke_color = style.get("strokeColor", "black")
        stroke_width = style.get("strokeWidth", 3)
        position = style.get("position", "center")
        bg_color = style.get("backgroundColor")
        bg_opacity = style.get("backgroundOpacity", 0.5)
        
        # Calculate Y position
        if position == "top":
            y_pos = int(self.height * 0.15)
        elif position == "bottom":
            y_pos = int(self.height * 0.75)
        else:  # center
            y_pos = int(self.height * 0.5)
        
        for sub in subtitles:
            start_time = sub["startTime"]
            end_time = sub["endTime"]
            text = sub["text"]
            
            try:
                # Create text clip
                txt_clip = TextClip(
                    text,
                    fontsize=font_size,
                    font=font_name,
                    color=font_color,
                    stroke_color=stroke_color,
                    stroke_width=stroke_width,
                    method="caption",
                    size=(int(self.width * 0.9), None),
                    align="center",
                )
                
                # Add background if specified
                if bg_color:
                    txt_w, txt_h = txt_clip.size
                    padding = 20
                    
                    # Parse background color
                    if bg_color.startswith("#"):
                        r = int(bg_color[1:3], 16)
                        g = int(bg_color[3:5], 16)
                        b = int(bg_color[5:7], 16)
                        bg_rgb = (r, g, b)
                    else:
                        bg_rgb = (0, 0, 0)
                    
                    bg_clip = ColorClip(
                        size=(txt_w + padding * 2, txt_h + padding),
                        color=bg_rgb
                    ).set_opacity(bg_opacity)
                    
                    # Composite text over background
                    txt_clip = CompositeVideoClip([
                        bg_clip,
                        txt_clip.set_position("center")
                    ], size=(txt_w + padding * 2, txt_h + padding))
                
                # Set timing and position
                txt_clip = (txt_clip
                    .set_start(start_time)
                    .set_duration(end_time - start_time)
                    .set_position(("center", y_pos)))
                
                subtitle_clips.append(txt_clip)
                
            except Exception as e:
                print(f"Warning: Could not create subtitle for '{text}': {e}")
                continue
        
        if not subtitle_clips:
            # Return empty transparent clip
            return ColorClip(
                size=(self.width, self.height),
                color=(0, 0, 0)
            ).set_opacity(0).set_duration(duration)
        
        return CompositeVideoClip(
            subtitle_clips,
            size=(self.width, self.height)
        ).set_duration(duration)
    
    def add_audio(
        self,
        video_clip: VideoFileClip,
        narration_path: str,
        music_path: Optional[str] = None,
        narration_volume: float = 1.0,
        music_volume: float = 0.15
    ) -> VideoFileClip:
        """Add narration and optional background music"""
        
        audio_clips = []
        
        # Load narration
        narration = AudioFileClip(narration_path)
        narration = narration.volumex(narration_volume)
        audio_clips.append(narration)
        
        # Load background music if provided
        if music_path and os.path.exists(music_path):
            music = AudioFileClip(music_path)
            
            # Loop music if shorter than video
            if music.duration < video_clip.duration:
                n_loops = int(np.ceil(video_clip.duration / music.duration))
                music = concatenate_audioclips([music] * n_loops)
            
            music = music.subclip(0, video_clip.duration)
            music = music.volumex(music_volume)
            
            # Fade out music at the end
            music = music.audio_fadeout(3)
            
            audio_clips.append(music)
        
        # Composite audio
        if len(audio_clips) > 1:
            final_audio = CompositeAudioClip(audio_clips)
        else:
            final_audio = audio_clips[0]
        
        return video_clip.set_audio(final_audio)
    
    def assemble_video(
        self,
        story_id: str,
        audio_path: str,
        subtitles: List[Dict[str, Any]],
        background_path: Optional[str] = None,
        music_path: Optional[str] = None,
        subtitle_style: Optional[Dict[str, Any]] = None
    ) -> str:
        """Assemble final video from all components"""
        
        print(f"Assembling video for story: {story_id}")
        
        # Load audio to get duration
        audio = AudioFileClip(audio_path)
        duration = audio.duration
        audio.close()
        
        print(f"  Duration: {duration:.1f}s")
        
        # Create background
        print("  Creating background...")
        background = self.create_background(duration, background_path)
        
        # Create subtitle overlay
        if subtitles and subtitle_style:
            print("  Creating subtitles...")
            subtitle_overlay = self.create_subtitle_clip(
                subtitles, duration, subtitle_style
            )
            
            # Composite video with subtitles
            video = CompositeVideoClip([background, subtitle_overlay])
        else:
            video = background
        
        # Add audio
        print("  Adding audio...")
        video = self.add_audio(
            video,
            audio_path,
            music_path,
            self.config.get("voiceVolume", 1.0),
            self.config.get("musicVolume", 0.15)
        )
        
        # Output path
        format_suffix = "shorts" if self.height > self.width else "standard"
        output_path = self.output_dir / f"{story_id}_{format_suffix}.mp4"
        
        # Render video
        print(f"  Rendering to: {output_path}")
        video.write_videofile(
            str(output_path),
            fps=self.fps,
            codec="libx264",
            audio_codec="aac",
            preset="medium",
            threads=4,
            logger=None,  # Suppress moviepy progress bar
        )
        
        # Cleanup
        video.close()
        background.close()
        
        print(f"  Video saved: {output_path}")
        return str(output_path)


def concatenate_audioclips(clips):
    """Helper to concatenate audio clips"""
    from moviepy.editor import concatenate_audioclips as concat
    return concat(clips)


def main():
    """CLI entry point"""
    parser = argparse.ArgumentParser(description="Assemble Reddit story video")
    parser.add_argument("--config", required=True, help="Path to config JSON file")
    parser.add_argument("--story-id", required=True, help="Story ID")
    parser.add_argument("--audio", required=True, help="Path to narration audio")
    parser.add_argument("--subtitles", help="Path to subtitles JSON file")
    parser.add_argument("--background", help="Path to background video")
    parser.add_argument("--music", help="Path to background music")
    parser.add_argument("--output", help="Output directory override")
    
    args = parser.parse_args()
    
    # Load config
    with open(args.config, "r") as f:
        config = json.load(f)
    
    if args.output:
        config["output_dir"] = args.output
    
    # Load subtitles if provided
    subtitles = []
    if args.subtitles and os.path.exists(args.subtitles):
        with open(args.subtitles, "r") as f:
            subtitles_data = json.load(f)
            subtitles = subtitles_data.get("entries", subtitles_data)
    
    # Get subtitle style from config
    subtitle_style = config.get("subtitleStyle", {
        "fontName": "Arial-Bold",
        "fontSize": 48,
        "fontColor": "white",
        "strokeColor": "black",
        "strokeWidth": 3,
        "position": "center",
    })
    
    # Assemble video
    assembler = VideoAssembler(config)
    output_path = assembler.assemble_video(
        story_id=args.story_id,
        audio_path=args.audio,
        subtitles=subtitles,
        background_path=args.background,
        music_path=args.music,
        subtitle_style=subtitle_style,
    )
    
    # Output result as JSON for Node.js to parse
    result = {
        "success": True,
        "output_path": output_path,
        "story_id": args.story_id,
    }
    print(json.dumps(result))


if __name__ == "__main__":
    main()
