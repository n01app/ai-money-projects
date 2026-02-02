#!/usr/bin/env python3
"""
Video Effects for Reddit Stories
Advanced visual effects and transitions
"""

import numpy as np
from moviepy.editor import (
    VideoFileClip,
    TextClip,
    CompositeVideoClip,
    ColorClip,
)
from typing import List, Tuple, Callable


def zoom_in_effect(clip: VideoFileClip, zoom_ratio: float = 0.04) -> VideoFileClip:
    """Apply slow zoom in effect (Ken Burns style)"""
    def zoom_filter(get_frame, t):
        frame = get_frame(t)
        h, w = frame.shape[:2]
        
        # Calculate zoom based on time
        zoom = 1 + (zoom_ratio * t / clip.duration)
        
        # Calculate new dimensions
        new_h, new_w = int(h * zoom), int(w * zoom)
        
        # Resize frame
        from PIL import Image
        img = Image.fromarray(frame)
        img = img.resize((new_w, new_h), Image.LANCZOS)
        
        # Center crop to original size
        left = (new_w - w) // 2
        top = (new_h - h) // 2
        img = img.crop((left, top, left + w, top + h))
        
        return np.array(img)
    
    return clip.fl(zoom_filter)


def pulse_effect(clip: VideoFileClip, frequency: float = 0.5) -> VideoFileClip:
    """Apply subtle pulse/breathing effect"""
    def pulse_filter(get_frame, t):
        frame = get_frame(t)
        
        # Calculate brightness modifier
        pulse = 1 + 0.05 * np.sin(2 * np.pi * frequency * t)
        
        # Apply brightness
        frame = np.clip(frame * pulse, 0, 255).astype(np.uint8)
        
        return frame
    
    return clip.fl(pulse_filter)


def vignette_effect(
    clip: VideoFileClip,
    strength: float = 0.5,
    radius: float = 1.0
) -> VideoFileClip:
    """Apply vignette (dark corners) effect"""
    h, w = clip.h, clip.w
    
    # Create vignette mask
    Y, X = np.ogrid[:h, :w]
    center_y, center_x = h / 2, w / 2
    
    # Normalized distance from center
    dist = np.sqrt((X - center_x)**2 + (Y - center_y)**2)
    max_dist = np.sqrt(center_x**2 + center_y**2)
    dist_normalized = dist / max_dist
    
    # Vignette mask (1 in center, 0 at edges)
    vignette_mask = 1 - (dist_normalized / radius) ** 2 * strength
    vignette_mask = np.clip(vignette_mask, 0, 1)
    vignette_mask = np.dstack([vignette_mask] * 3)  # Apply to all channels
    
    def vignette_filter(get_frame, t):
        frame = get_frame(t)
        return (frame * vignette_mask).astype(np.uint8)
    
    return clip.fl(vignette_filter)


def create_gradient_background(
    width: int,
    height: int,
    duration: float,
    color1: Tuple[int, int, int] = (30, 30, 40),
    color2: Tuple[int, int, int] = (10, 10, 20),
    direction: str = "vertical"
) -> VideoFileClip:
    """Create animated gradient background"""
    
    def make_frame(t):
        # Create gradient
        if direction == "vertical":
            gradient = np.linspace(0, 1, height).reshape(height, 1, 1)
        else:
            gradient = np.linspace(0, 1, width).reshape(1, width, 1)
        
        gradient = np.tile(gradient, (1 if direction == "vertical" else height,
                                       width if direction == "vertical" else 1, 3))
        
        # Interpolate colors
        color1_arr = np.array(color1)
        color2_arr = np.array(color2)
        
        frame = color1_arr + gradient * (color2_arr - color1_arr)
        
        return frame.astype(np.uint8)
    
    return VideoFileClip(make_frame, duration=duration).set_fps(30)


def create_animated_text(
    text: str,
    duration: float,
    size: Tuple[int, int],
    font_size: int = 48,
    animation: str = "fade"  # "fade", "slide", "typewriter", "bounce"
) -> TextClip:
    """Create animated text with various effects"""
    
    if animation == "typewriter":
        # Typewriter effect - reveal text character by character
        chars_per_second = len(text) / (duration * 0.8)
        
        def make_frame(t):
            chars_to_show = int(t * chars_per_second)
            visible_text = text[:chars_to_show]
            
            txt_clip = TextClip(
                visible_text + "_" if chars_to_show < len(text) else visible_text,
                fontsize=font_size,
                color="white",
                font="Arial-Bold",
            )
            return txt_clip.get_frame(0)
        
        return VideoFileClip(make_frame, duration=duration).set_fps(30)
    
    # Basic text clip with animation
    txt_clip = TextClip(
        text,
        fontsize=font_size,
        color="white",
        font="Arial-Bold",
        stroke_color="black",
        stroke_width=2,
    )
    
    if animation == "fade":
        txt_clip = txt_clip.crossfadein(0.5).crossfadeout(0.5)
    elif animation == "slide":
        txt_clip = txt_clip.set_position(lambda t: ("center", size[1] * 0.5 + 50 * np.sin(t)))
    elif animation == "bounce":
        txt_clip = txt_clip.set_position(
            lambda t: ("center", size[1] * 0.5 - 20 * abs(np.sin(2 * np.pi * t)))
        )
    
    return txt_clip.set_duration(duration)


def create_progress_bar(
    width: int,
    height: int,
    duration: float,
    bar_height: int = 5,
    color: Tuple[int, int, int] = (255, 0, 0),
    position: str = "bottom"
) -> VideoFileClip:
    """Create animated progress bar"""
    
    def make_frame(t):
        # Create transparent frame
        frame = np.zeros((height, width, 4), dtype=np.uint8)
        
        # Calculate progress
        progress = t / duration
        bar_width = int(width * progress)
        
        # Position bar
        if position == "bottom":
            y_start = height - bar_height
        elif position == "top":
            y_start = 0
        else:
            y_start = (height - bar_height) // 2
        
        # Draw bar
        frame[y_start:y_start + bar_height, :bar_width, :3] = color
        frame[y_start:y_start + bar_height, :bar_width, 3] = 255  # Alpha
        
        return frame
    
    return VideoFileClip(make_frame, duration=duration, has_mask=True).set_fps(30)


def apply_color_grade(
    clip: VideoFileClip,
    preset: str = "cinematic"
) -> VideoFileClip:
    """Apply color grading preset"""
    
    presets = {
        "cinematic": {
            "contrast": 1.1,
            "saturation": 0.9,
            "warmth": 0.02,
        },
        "moody": {
            "contrast": 1.2,
            "saturation": 0.7,
            "warmth": -0.05,
        },
        "vibrant": {
            "contrast": 1.0,
            "saturation": 1.3,
            "warmth": 0.0,
        },
        "vintage": {
            "contrast": 0.9,
            "saturation": 0.8,
            "warmth": 0.05,
        },
    }
    
    settings = presets.get(preset, presets["cinematic"])
    
    def grade_filter(get_frame, t):
        frame = get_frame(t).astype(np.float32)
        
        # Apply contrast
        frame = (frame - 128) * settings["contrast"] + 128
        
        # Apply saturation (simple RGB average method)
        gray = frame.mean(axis=2, keepdims=True)
        frame = gray + settings["saturation"] * (frame - gray)
        
        # Apply warmth (shift R and B channels)
        warmth = settings["warmth"] * 255
        frame[:, :, 0] += warmth  # Red
        frame[:, :, 2] -= warmth  # Blue
        
        return np.clip(frame, 0, 255).astype(np.uint8)
    
    return clip.fl(grade_filter)


def create_transition(
    clip1: VideoFileClip,
    clip2: VideoFileClip,
    duration: float = 1.0,
    transition_type: str = "crossfade"
) -> VideoFileClip:
    """Create transition between two clips"""
    
    if transition_type == "crossfade":
        # Simple crossfade
        clip1 = clip1.crossfadeout(duration)
        clip2 = clip2.crossfadein(duration).set_start(clip1.duration - duration)
        return CompositeVideoClip([clip1, clip2])
    
    elif transition_type == "wipe":
        # Left to right wipe
        def wipe_mask(t):
            progress = t / duration
            mask = np.zeros((clip2.h, clip2.w))
            wipe_pos = int(progress * clip2.w)
            mask[:, :wipe_pos] = 1
            return mask
        
        clip2_masked = clip2.set_mask(VideoFileClip(wipe_mask, duration=duration))
        clip2_masked = clip2_masked.set_start(clip1.duration - duration)
        
        return CompositeVideoClip([clip1, clip2_masked])
    
    else:
        # Default: simple concatenate
        from moviepy.editor import concatenate_videoclips
        return concatenate_videoclips([clip1, clip2])


# Export all effects
__all__ = [
    "zoom_in_effect",
    "pulse_effect",
    "vignette_effect",
    "create_gradient_background",
    "create_animated_text",
    "create_progress_bar",
    "apply_color_grade",
    "create_transition",
]
