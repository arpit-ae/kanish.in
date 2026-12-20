package in.kanish.rubaru;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
public final class MainActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://kanish.in/rubaru/"));
        Bundle options = new Bundle();
        options.putBinder("android.support.customtabs.extra.SESSION", null);
        intent.putExtras(options);
        startActivity(intent);
        finish();
    }
}
