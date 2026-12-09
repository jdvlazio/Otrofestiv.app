// ── MainActivity.kt — entrada del reloj Wear OS ───────────────────────────────
// Navegación: Mi Plan (inicio) → Programa → Ficha. Volver = deslizar a la derecha,
// el gesto propio de Wear OS (SwipeDismissableNavHost).

package app.otrofestiv.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController

class MainActivity : ComponentActivity() {
    private val model: WatchModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        intent?.getStringExtra("demo")?.let { model.startDemo(it) }   // solo versión de prueba
        setContent {
            MaterialTheme {
                val nav = rememberSwipeDismissableNavController()
                SwipeDismissableNavHost(navController = nav, startDestination = "plan") {
                    composable("plan") {
                        RootScreen(model,
                            openProgram = { nav.navigate("program") },
                            openDetail = { model.selected = it; nav.navigate("detail") })
                    }
                    composable("program") {
                        ProgramScreen(model, openDetail = { model.selected = it; nav.navigate("detail") })
                    }
                    composable("detail") {
                        model.selected?.let { FilmDetail(model, it) }
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        model.onResume()
    }

    override fun onPause() {
        super.onPause()
        model.onPause()
    }
}
