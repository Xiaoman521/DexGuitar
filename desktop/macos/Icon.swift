import AppKit
let dir=URL(fileURLWithPath:CommandLine.arguments[1])
for size in [16,32,128,256,512] {
    for scale in 1...2{
        let n=size*scale
        let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:n,pixelsHigh:n,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
        let ctx=NSGraphicsContext.current!.cgContext
        ctx.scaleBy(x:CGFloat(n)/1024,y:CGFloat(n)/1024)
        NSColor(srgbRed:0.07,green:0.09,blue:0.08,alpha:1).setFill()
        NSBezierPath(roundedRect:NSRect(x:65,y:65,width:894,height:894),xRadius:196,yRadius:196).fill()
        let green=NSColor(srgbRed:0.75,green:0.98,blue:0.45,alpha:1)
        green.setFill()
        let pick=NSBezierPath()
        pick.move(to:NSPoint(x:274,y:715))
        pick.curve(to:NSPoint(x:801,y:616),controlPoint1:NSPoint(x:426,y:862),controlPoint2:NSPoint(x:888,y:840))
        pick.curve(to:NSPoint(x:537,y:212),controlPoint1:NSPoint(x:741,y:455),controlPoint2:NSPoint(x:632,y:280))
        pick.curve(to:NSPoint(x:274,y:715),controlPoint1:NSPoint(x:373,y:108),controlPoint2:NSPoint(x:128,y:572))
        pick.fill()
        NSColor(srgbRed:0.066,green:0.094,blue:0.073,alpha:1).setStroke()
        for i in 0..<3{
            let wave=NSBezierPath();wave.lineWidth=39;wave.lineCapStyle = .round
            wave.move(to:NSPoint(x:366+i*31,y:540-i*99))
            wave.line(to:NSPoint(x:573+(i==1 ? 104:0),y:661-i*99+(i==1 ? 37:-i*15)))
            wave.stroke()
        }
        NSGraphicsContext.restoreGraphicsState()
        let path="icon_\(size)x\(size)"+(scale==2 ? "@2x":"")+".png"
        try rep.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(path))
    }
}
