use webview2_com::{
    AcceleratorKeyPressedEventHandler,
    Microsoft::Web::WebView2::Win32::ICoreWebView2AcceleratorKeyPressedEventArgs2,
};
use windows_core::Interface;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL, VK_F, VK_F3};

pub fn disable_browser_find(window: &tauri::WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut key = 0;
            args.VirtualKey(&mut key)?;
            if (key == u32::from(VK_F3)
                || (key == u32::from(VK_F) && GetKeyState(i32::from(VK_CONTROL)) < 0))
                && let Ok(args) = args.cast::<ICoreWebView2AcceleratorKeyPressedEventArgs2>()
            {
                // Keep delivering the key to the page without running the browser action.
                args.SetIsBrowserAcceleratorKeyEnabled(false)?;
            }
            Ok(())
        }));
        let _ = webview
            .controller()
            .add_AcceleratorKeyPressed(&handler, &mut 0);
    });
}
